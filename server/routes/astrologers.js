const express = require("express");
const router = express.Router();
const pool = require("../config/db");

// Standardizes human-friendly category names to search codes
const normalizeCategory = (cat) => {
  if (!cat) return null;
  const clean = cat.toLowerCase().trim();
  if (
    clean.includes("love") ||
    clean.includes("relationship") ||
    clean.includes("compat")
  )
    return "LOVE";
  if (
    clean.includes("career") ||
    clean.includes("wealth") ||
    clean.includes("job")
  )
    return "CAREER";
  if (clean.includes("kundli") || clean.includes("horoscope")) return "KUNDLI";
  if (clean.includes("vedic")) return "VEDIC";
  if (clean.includes("tarot")) return "TAROT";
  if (clean.includes("vastu")) return "VASTU";
  return clean.toUpperCase().replace(/\s+/g, "_");
};

// 1. GET /api/astrologers - Fetch all astrologers or filter by category code (e.g. ?category=LOVE)
router.get("/", async (req, res) => {
  const { category } = req.query;

  try {
    let query = "SELECT * FROM astrologers";
    let values = [];

    if (category) {
      const targetCode = normalizeCategory(category);
      query += ` WHERE ($1 = ANY(categories) OR $2 = ANY(categories) OR UPPER(category) LIKE $3)`;
      values.push(
        targetCode,
        category.toUpperCase(),
        `%${category.toUpperCase()}%`,
      );
    }

    query += " ORDER BY rating DESC";

    const result = await pool.query(query, values);
    res.json(result.rows);
  } catch (err) {
    console.error("Error fetching astrologers from database:", err);
    res.status(500).json({ error: "Server error while fetching astrologers" });
  }
});

// 2. GET /api/astrologers/me - Fetch logged-in astrologer profile via Firebase UID or Email
router.get("/me", async (req, res) => {
  try {
    const { firebase_uid, email } = req.query;

    if (!firebase_uid && !email) {
      return res
        .status(400)
        .json({ error: "firebase_uid or email is required" });
    }

    let result;
    if (firebase_uid) {
      result = await pool.query(
        `SELECT id, name, email, firebase_uid, category, categories, experience, price_per_min, 
                languages, expertise, bio, image, status, status_type, rating, reviews_count 
         FROM astrologers 
         WHERE firebase_uid = $1`,
        [firebase_uid],
      );
    } else {
      result = await pool.query(
        `SELECT id, name, email, firebase_uid, category, categories, experience, price_per_min, 
                languages, expertise, bio, image, status, status_type, rating, reviews_count 
         FROM astrologers 
         WHERE email = $1`,
        [email],
      );
    }

    if (result.rows.length === 0) {
      return res
        .status(404)
        .json({ error: "Astrologer profile not found in database." });
    }

    res.json({ success: true, astrologer: result.rows[0] });
  } catch (err) {
    console.error("Error fetching current astrologer:", err);
    res.status(500).json({ error: "Failed to retrieve astrologer profile" });
  }
});

// 3. POST /api/astrologers/profile - Save or link profile details after Firebase Signup
router.post("/profile", async (req, res) => {
  try {
    const {
      firebase_uid,
      email,
      name,
      category,
      categories,
      experience,
      price_per_min,
      languages,
      expertise,
      bio,
      image,
    } = req.body;

    if (!firebase_uid || !email || !name) {
      return res
        .status(400)
        .json({ error: "firebase_uid, email, and name are required." });
    }

    let rawCategories = [];
    if (Array.isArray(categories) && categories.length > 0) {
      rawCategories = categories;
    } else if (category) {
      rawCategories = [category];
    } else {
      rawCategories = ["Vedic Astrology"];
    }

    const categoriesArray = Array.from(
      new Set(rawCategories.map((c) => normalizeCategory(c)).filter(Boolean)),
    );

    const primaryCategory = rawCategories[0] || "Vedic Astrology";

    const languagesArray = Array.isArray(languages)
      ? languages
      : (languages || "English, Hindi").split(",").map((l) => l.trim());

    const expertiseArray = Array.isArray(expertise) ? expertise : rawCategories;

    const existing = await pool.query(
      "SELECT id FROM astrologers WHERE email = $1 OR firebase_uid = $2",
      [email, firebase_uid],
    );

    if (existing.rows.length > 0) {
      const updated = await pool.query(
        `UPDATE astrologers 
         SET firebase_uid = $1, 
             name = COALESCE($2, name), 
             category = COALESCE($3, category),
             categories = $4,
             price_per_min = COALESCE($5, price_per_min),
             image = COALESCE($6, image),
             bio = COALESCE($7, bio),
             updated_at = NOW()
         WHERE id = $8
         RETURNING *`,
        [
          firebase_uid,
          name,
          primaryCategory,
          categoriesArray,
          price_per_min,
          image,
          bio,
          existing.rows[0].id,
        ],
      );
      return res.json({ success: true, astrologer: updated.rows[0] });
    }

    const result = await pool.query(
      `INSERT INTO astrologers 
        (firebase_uid, email, name, category, categories, experience, price_per_min, languages, expertise, bio, image, status, status_type, rating, reviews_count)
       VALUES 
        ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Online Now', 'available', 5.0, 0)
       RETURNING id, firebase_uid, email, name, category, categories, experience, price_per_min, languages, expertise, bio, image, status, status_type`,
      [
        firebase_uid,
        email,
        name,
        primaryCategory,
        categoriesArray,
        experience || "5+",
        parseFloat(price_per_min) || 45.0,
        languagesArray,
        expertiseArray,
        bio || "Certified Vedic Astrologer.",
        image ||
          "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400",
      ],
    );

    res.status(201).json({
      success: true,
      astrologer: result.rows[0],
    });
  } catch (err) {
    console.error("Error creating astrologer profile:", err);
    res.status(500).json({ error: "Failed to save astrologer profile" });
  }
});

// 4. PATCH /api/astrologers/:id - Direct update for status, price, image, bio, profile, and categories
async function handlePatchAstrologer(req, res) {
  try {
    const { id } = req.params;
    const {
      status,
      status_type,
      price_per_min,
      image,
      bio,
      categories,
      name,
      category,
      experience,
      languages,
    } = req.body;
    const astroIdInt = parseInt(id, 10);

    if (isNaN(astroIdInt)) {
      return res.status(400).json({ error: "Invalid astrologer ID" });
    }

    const updates = [];
    const values = [];
    let idx = 1;

    if (status !== undefined) {
      updates.push(`status = $${idx++}`);
      values.push(status);
    }
    if (status_type !== undefined) {
      updates.push(`status_type = $${idx++}`);
      values.push(status_type);
    }
    if (price_per_min !== undefined) {
      updates.push(`price_per_min = $${idx++}`);
      values.push(parseFloat(price_per_min));
    }
    if (image !== undefined) {
      updates.push(`image = $${idx++}`);
      values.push(image);
    }
    if (bio !== undefined) {
      updates.push(`bio = $${idx++}`);
      values.push(bio);
    }
    if (name !== undefined) {
      updates.push(`name = $${idx++}`);
      values.push(name);
    }
    if (category !== undefined) {
      updates.push(`category = $${idx++}`);
      values.push(category);
    }
    if (experience !== undefined) {
      updates.push(`experience = $${idx++}`);
      values.push(experience);
    }
    if (languages !== undefined) {
      const langArr = Array.isArray(languages)
        ? languages
        : String(languages)
            .split(",")
            .map((l) => l.trim())
            .filter(Boolean);
      updates.push(`languages = $${idx++}`);
      values.push(langArr);
    }
    if (categories && Array.isArray(categories)) {
      const normalized = categories
        .map((c) => normalizeCategory(c))
        .filter(Boolean);
      updates.push(`categories = $${idx++}`);
      values.push(normalized);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: "No valid fields to update" });
    }

    const query = `UPDATE astrologers SET ${updates.join(", ")} WHERE id = $${idx} RETURNING id, name, category, experience, languages, status, status_type, price_per_min, image, bio, categories`;
    values.push(astroIdInt);

    const updated = await pool.query(query, values);

    if (updated.rows.length === 0) {
      return res.status(404).json({ error: "Astrologer not found" });
    }

    res.json({ success: true, astrologer: updated.rows[0] });
  } catch (err) {
    console.error("Error updating astrologer profile:", err);
    res.status(500).json({ error: "Failed to update profile" });
  }
}

router.patch("/:id", handlePatchAstrologer);

// Backward-compatible alias for /status
router.patch("/:id/status", handlePatchAstrologer);

// 5. GET /api/astrologers/:id - Fetch individual astrologer profile
router.get("/:id", async (req, res) => {
  const { id } = req.params;
  const astroIdInt = parseInt(id, 10);

  if (isNaN(astroIdInt)) {
    return res.status(400).json({ error: "Invalid astrologer ID" });
  }

  try {
    const result = await pool.query("SELECT * FROM astrologers WHERE id = $1", [
      astroIdInt,
    ]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Astrologer not found" });
    }

    const astrologer = result.rows[0];

    const specialties = astrologer.expertise
      ? astrologer.expertise.map((exp, idx) => ({
          id: idx + 1,
          title: exp,
          description: `Specialized guidance and astrological remedies for ${exp.toLowerCase()}.`,
        }))
      : [];

    res.json({
      ...astrologer,
      bio:
        astrologer.bio ||
        `Practicing Vedic astrologer with over ${astrologer.experience || "8+"} years of experience.`,
      specialties,
    });
  } catch (err) {
    console.error("Error fetching individual astrologer:", err);
    res
      .status(500)
      .json({ error: "Server error while fetching astrologer profile" });
  }
});

module.exports = router;
