import React, { useState, useEffect, useRef } from "react";
import "./AstrologerProfilePage.css";
import logoImg from "../assets/logo.png";
import heroBg from "../assets/hero-card-bg.png";
import aboutBannerBg from "../assets/about-banner-bg.png";
import revDivBg from "../assets/rev-div-bg.png";
import chatBg from "../assets/chat-bg.png";
import callBg from "../assets/call-bg.png";
import whyConsultBg from "../assets/why-consult-bg.png";
import ratingCardBg from "../assets/rating-card-bg.png";
import { useAuth } from "../AuthContext";

export default function AstrologerProfilePage({
  astrologerId,
  onBack,
  onOpenAuth,
  onOpenSidebar,
  onStartChat,
  onStartCall,
  walletBalance = 500,
  onRechargeWallet,
  userProfile,
  setIsDetailsModalOpen,
  activeSession,
  onResumeChat,
}) {
  const { currentUser, logout } = useAuth();
  const [astrologer, setAstrologer] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Profile Header Dropdown
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileDropdownRef = useRef(null);

  // Custom Time Booking States
  const [selectedFormat, setSelectedFormat] = useState("chat"); // 'chat' | 'call'
  const [selectedDuration, setSelectedDuration] = useState(15); // 'per_min' | 5 | 10 | 15 | 30 | 45 | 60

  // Reviews & Profile Tabs
  const [isAboutExpanded, setIsAboutExpanded] = useState(true);
  const [reviewSort, setReviewSort] = useState("recent");
  const [reviewsList, setReviewsList] = useState([]);
  const [helpfulVotes, setHelpfulVotes] = useState({});
  const [showAddReviewModal, setShowAddReviewModal] = useState(false);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [newComment, setNewComment] = useState("");

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(e.target)
      ) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    let isMounted = true;
    async function fetchAstrologerAndReviews() {
      setIsLoading(true);
      setError(null);
      try {
        const [astroRes, revRes] = await Promise.all([
          fetch(`http://localhost:5000/api/astrologers/${astrologerId}`),
          fetch(
            `http://localhost:5000/api/astrologers/${astrologerId}/reviews`,
          ),
        ]);

        if (!astroRes.ok)
          throw new Error(`Astrologer not found (ID: ${astrologerId})`);

        const astroData = await astroRes.json();
        let reviewsData = [];
        if (revRes.ok) reviewsData = await revRes.json();

        if (isMounted) {
          setAstrologer(astroData);
          setReviewsList(reviewsData);
        }
      } catch (err) {
        console.error("Error loading astrologer or reviews:", err);
        if (isMounted) setError("Could not find astrologer details.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    if (astrologerId) fetchAstrologerAndReviews();
    return () => {
      isMounted = false;
    };
  }, [astrologerId]);

  if (isLoading) {
    return (
      <div className="profile-loading-screen">
        <div className="spinner"></div>
        <p>Loading spiritual guide profile...</p>
      </div>
    );
  }

  if (error || !astrologer) {
    return (
      <div className="profile-loading-screen">
        <h2>Profile Unavailable</h2>
        <p>{error || "Astrologer not found."}</p>
        <button className="btn-back-link" onClick={onBack}>
          &larr; Back to Directory
        </button>
      </div>
    );
  }

  const getUserDisplayName = () => {
    if (userProfile?.displayName) return userProfile.displayName;
    if (!currentUser) return "";
    if (currentUser.isAnonymous) return "Guest User";
    if (currentUser.displayName) return currentUser.displayName;
    return currentUser.email ? currentUser.email.split("@")[0] : "User";
  };

  const getUserInitial = () => {
    const name = getUserDisplayName();
    return name ? name.charAt(0).toUpperCase() : "U";
  };

  const handleHelpfulClick = async (revId) => {
    if (helpfulVotes[revId]) return;
    setHelpfulVotes((prev) => ({ ...prev, [revId]: true }));
    setReviewsList((prev) =>
      prev.map((r) =>
        r.id === revId
          ? { ...r, helpful_count: (r.helpful_count || 0) + 1 }
          : r,
      ),
    );
    try {
      await fetch(`http://localhost:5000/api/reviews/${revId}/helpful`, {
        method: "POST",
      });
    } catch (err) {
      console.error("Error logging helpful vote:", err);
    }
  };

  const handleAddReviewSubmit = async (e) => {
    e.preventDefault();
    if (!newComment.trim() || isSubmittingReview) return;
    setIsSubmittingReview(true);
    const authorName = currentUser
      ? currentUser.displayName || currentUser.email?.split("@")[0] || "Seeker"
      : "Anonymous Seeker";

    try {
      const res = await fetch(
        `http://localhost:5000/api/astrologers/${astrologerId}/reviews`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_name: authorName,
            rating: Number(newRating),
            comment: newComment.trim(),
          }),
        },
      );

      if (res.ok) {
        const saved = await res.json();
        setReviewsList((prev) => [saved, ...prev]);
        setNewComment("");
        setNewRating(5);
        setShowAddReviewModal(false);
      }
    } catch (err) {
      console.error("Failed to save review:", err);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const sortedReviews = [...reviewsList].sort((a, b) => {
    if (reviewSort === "highest") return b.rating - a.rating;
    if (reviewSort === "lowest") return a.rating - b.rating;
    return b.id - a.id;
  });

  const totalWrittenReviews = reviewsList.length;
  const sumRatings = reviewsList.reduce(
    (acc, curr) => acc + Number(curr.rating),
    0,
  );
  const liveAverageRating =
    totalWrittenReviews > 0
      ? (sumRatings / totalWrittenReviews).toFixed(1)
      : astrologer.rating
        ? Number(astrologer.rating).toFixed(1)
        : "5.0";

  const ratingCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  reviewsList.forEach((r) => {
    const star = Math.floor(r.rating);
    if (ratingCounts[star] !== undefined) ratingCounts[star]++;
  });

  const baseConsultationsRaw = astrologer.reviews_count
    ? String(astrologer.reviews_count).trim()
    : "100+";
  const displayConsultations = baseConsultationsRaw.endsWith("+")
    ? baseConsultationsRaw
    : `${baseConsultationsRaw}+`;
  const displayCategory =
    astrologer.category ||
    (astrologer.categories && astrologer.categories[0]) ||
    "Vedic Astrologer";
  const displayStatus =
    astrologer.status_type || astrologer.status || "Online Now";
  const isOnline = displayStatus.toLowerCase().includes("online");

  // Dynamic Rate Calculation
  const chatRatePerMin = Number(astrologer.price_per_min) || 70;
  const callRatePerMin = Math.round(chatRatePerMin * 1.15);
  const activeRate =
    selectedFormat === "chat" ? chatRatePerMin : callRatePerMin;

  const isPerMin = selectedDuration === "per_min";
  const totalCalculatedPrice = isPerMin
    ? activeRate
    : activeRate * Number(selectedDuration);
  const minRequiredBalance = isPerMin ? activeRate * 5 : totalCalculatedPrice;

  // Clean experience number extraction to avoid "16+ Years yrs"
  const expMatch = String(astrologer.experience || "").match(/\d+\+?/);
  const displayExp = expMatch ? `${expMatch[0]} Yrs` : "10+ Yrs";

  // Clean bio string to remove duplicate "Years years"
  const cleanBio = astrologer.bio
    ? astrologer.bio.replace(
        /(\d+\+?)\s*(?:years?|yrs?)\s+(?:years?|yrs?)/gi,
        "$1 years",
      )
    : `${astrologer.name} is a certified ${displayCategory} with over ${expMatch ? `${expMatch[0]} years` : "10+ years"} of experience in guiding seekers toward clarity and purpose.`;

  // Trigger Booking with Full Real Database Payload
  const handleBookingTrigger = () => {
    if (walletBalance < minRequiredBalance) {
      if (onRechargeWallet) {
        onRechargeWallet();
      } else {
        alert(
          `Insufficient balance! Please add at least ₹${minRequiredBalance - walletBalance} to start this session.`,
        );
      }
      return;
    }

    const sessionPayload = {
      ...astrologer,
      astrologerId: astrologer.id,
      format: selectedFormat,
      isPerMinute: isPerMin,
      duration: isPerMin ? "per_min" : Number(selectedDuration),
      ratePerMin: activeRate,
      totalPrice: totalCalculatedPrice,
    };

    if (selectedFormat === "chat" && onStartChat) {
      onStartChat(sessionPayload);
    } else if (selectedFormat === "call" && onStartCall) {
      onStartCall(sessionPayload);
    }
  };

  const isCurrentAstroSessionActive =
    activeSession &&
    (String(activeSession.id) === String(astrologer.id) ||
      String(activeSession.astrologerId) === String(astrologer.id));

  return (
    <div className="astrologer-profile-page">
      {/* Top Header */}
      <header className="profile-site-header">
        <div className="header-left">
          <button
            className="hamburger-toggle-btn"
            onClick={onOpenSidebar}
            aria-label="Open Sidebar"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <div
            className="header-logo-container"
            onClick={onBack}
            style={{ cursor: "pointer" }}
          >
            <img src={logoImg} alt="Mitram Logo" className="header-logo-only" />
          </div>
        </div>

        <nav className="nav-menu-pill">
          <button onClick={onBack} className="nav-link-btn">
            Home
          </button>
          <button onClick={onBack} className="nav-link-btn">
            Consultations
          </button>
          <button className="nav-link-btn active">Astrologer</button>
          <button onClick={onBack} className="nav-link-btn">
            Reviews
          </button>
          <button onClick={onBack} className="nav-link-btn">
            About
          </button>
        </nav>

        <div className="header-right" ref={profileDropdownRef}>
          {/* Top-Bar Wallet Pill */}
          <button
            type="button"
            className="header-wallet-pill"
            onClick={onRechargeWallet}
            title="Mitram Wallet - Click to recharge"
          >
            <div className="wallet-pill-icon-circle">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
                <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
                <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
              </svg>
            </div>
            <span className="wallet-pill-balance">
              ₹ {walletBalance.toLocaleString()}
            </span>
            <span className="wallet-pill-add-badge">+</span>
          </button>

          {currentUser ? (
            <div className="user-profile-wrapper">
              <button
                className="user-profile-btn"
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                aria-expanded={isProfileMenuOpen}
              >
                {currentUser.photoURL ? (
                  <img
                    src={currentUser.photoURL}
                    alt="Profile"
                    className="user-avatar-img"
                  />
                ) : (
                  <div className="user-avatar-placeholder">
                    {getUserInitial()}
                  </div>
                )}
                <span className="user-profile-name">
                  {getUserDisplayName()}
                </span>
                <svg
                  className={`dropdown-chevron ${isProfileMenuOpen ? "open" : ""}`}
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>

              {isProfileMenuOpen && (
                <div className="profile-dropdown-menu">
                  <div className="dropdown-header">
                    <p className="dropdown-user-name">{getUserDisplayName()}</p>
                    <p className="dropdown-user-sub">
                      {currentUser.isAnonymous ? "Guest Account" : "Member"}
                    </p>
                  </div>
                  <div className="dropdown-divider" />
                  <button
                    className="dropdown-item"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      if (setIsDetailsModalOpen) setIsDetailsModalOpen(true);
                    }}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                    Birth Details
                  </button>
                  <button
                    className="dropdown-item logout-item"
                    onClick={logout}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                    Log Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button className="btn-top-book" onClick={onOpenAuth}>
              Get Started
            </button>
          )}
        </div>
      </header>

      {/* ACTIVE CONSULTATION RETURN BANNER */}
      {isCurrentAstroSessionActive && (
        <div className="active-session-notification-banner">
          <div className="banner-left-info">
            <span className="live-indicator-dot"></span>
            <strong>
              Active Consultation in Progress with {astrologer.name}
            </strong>
          </div>
          <button
            type="button"
            className="btn-resume-session-banner"
            onClick={onResumeChat}
          >
            Return to Active Chat &rarr;
          </button>
        </div>
      )}

      {/* Main Profile Grid */}
      <div className="profile-main-grid" style={{ marginTop: "20px" }}>
        {/* Left Column: Hero, About, Reviews */}
        <div className="profile-left-column">
          <div className="profile-hero-card">
            <div className="profile-image-container">
              <img src={astrologer.image} alt={astrologer.name} />
              <span
                className={`online-status-badge ${isOnline ? "is-online" : "is-offline"}`}
              >
                <span className="status-dot"></span> {displayStatus}
              </span>
            </div>

            <div
              className="profile-hero-details"
              style={{ backgroundImage: `url(${heroBg})` }}
            >
              <span className="profile-tag">{displayCategory}</span>
              <h1>
                {astrologer.name}{" "}
                <span className="verified-check" title="Verified Astrologer">
                  ✓
                </span>
              </h1>
              <p className="profile-tagline">
                Guiding you with clarity, compassion and ancient wisdom.
              </p>

              <div className="profile-stats-row">
                <div className="stat-pill">
                  <div>
                    <strong>{displayExp}</strong>
                    <span>Experience</span>
                  </div>
                </div>
                <div className="stat-pill">
                  <div>
                    <strong>{displayConsultations}</strong>
                    <span>Consultations</span>
                  </div>
                </div>
                <div className="stat-pill">
                  <div>
                    <strong>{liveAverageRating}</strong>
                    <span>({totalWrittenReviews} reviews)</span>
                  </div>
                </div>
              </div>

              <div className="profile-expertise-pills">
                {astrologer.expertise && astrologer.expertise.length > 0 ? (
                  astrologer.expertise.map((exp, idx) => (
                    <span key={`exp-${idx}`} className="expertise-pill">
                      {exp}
                    </span>
                  ))
                ) : (
                  <span className="expertise-pill">Vedic Astrology</span>
                )}
                {astrologer.languages &&
                  astrologer.languages.length > 0 &&
                  astrologer.languages.map((lang, idx) => (
                    <span
                      key={`lang-${idx}`}
                      className="expertise-pill language-pill"
                    >
                      🗣️ {lang}
                    </span>
                  ))}
              </div>
            </div>
          </div>

          <div
            className="profile-section-card about-section-card"
            style={{ backgroundImage: `url(${aboutBannerBg})` }}
          >
            <div
              className="section-header-collapsible"
              onClick={() => setIsAboutExpanded(!isAboutExpanded)}
            >
              <div className="title-with-icon">
                <h2>About {astrologer.name}</h2>
              </div>
              <span className={`chevron ${isAboutExpanded ? "expanded" : ""}`}>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </span>
            </div>
            {isAboutExpanded && (
              <div className="about-content-wrapper">
                <p className="about-text">{cleanBio}</p>
              </div>
            )}
          </div>

          <div
            className="profile-section-card reviews-section-card"
            id="reviews"
            style={{ backgroundImage: `url(${revDivBg})` }}
          >
            <div className="reviews-header-bar">
              <div>
                <h2>Client Reviews ({totalWrittenReviews})</h2>
              </div>
              <div className="reviews-actions-top">
                <button
                  className="btn-add-review"
                  onClick={() => setShowAddReviewModal(true)}
                >
                  Write a Review
                </button>
                <select
                  className="review-sort-select"
                  value={reviewSort}
                  onChange={(e) => setReviewSort(e.target.value)}
                >
                  <option value="recent">Most Recent</option>
                  <option value="highest">Highest Rating</option>
                  <option value="lowest">Lowest Rating</option>
                </select>
              </div>
            </div>

            <div className="reviews-list">
              {sortedReviews.length === 0 ? (
                <p className="no-reviews-notice">
                  No client reviews yet. Be the first to consult and leave a
                  review!
                </p>
              ) : (
                sortedReviews.map((rev) => (
                  <div key={rev.id} className="review-item">
                    <div className="review-header-row">
                      <div className="reviewer-avatar">
                        {rev.user_name ? rev.user_name[0].toUpperCase() : "S"}
                      </div>
                      <div className="reviewer-meta">
                        <h4>{rev.user_name}</h4>
                        <div className="review-stars">
                          {"★".repeat(rev.rating)}
                        </div>
                      </div>
                      <span className="review-date">
                        {rev.created_at || "Recent"}
                      </span>
                    </div>
                    <p className="review-comment">"{rev.comment}"</p>
                    <div className="review-footer-actions">
                      <button
                        className={`action-btn-pill ${helpfulVotes[rev.id] ? "voted" : ""}`}
                        onClick={() => handleHelpfulClick(rev.id)}
                      >
                        Like {rev.helpful_count || 0}
                      </button>
                      <button className="action-btn-pill">Reply</button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Start Consultation & Dynamic Time Booker */}
        <div className="profile-right-column">
          <div className="consultation-action-card">
            <h2>Start a Consultation</h2>
            <p className="consult-subtitle">
              Choose how you'd like to connect with {astrologer.name}.
            </p>

            {/* If an active session is currently running with this astrologer */}
            {isCurrentAstroSessionActive && (
              <div className="resume-consultation-banner-box">
                <p>
                  You have an ongoing consultation active right now with{" "}
                  {astrologer.name}.
                </p>
                <button
                  type="button"
                  className="btn-resume-primary"
                  onClick={onResumeChat}
                >
                  ▶ Resume Ongoing Chat Room
                </button>
              </div>
            )}

            {/* 1. Format Selection Tiles */}
            <div
              className={`consult-option-tile chat ${selectedFormat === "chat" ? "selected-tile" : ""}`}
              onClick={() => setSelectedFormat("chat")}
              style={{ backgroundImage: `url(${chatBg})` }}
            >
              <div className="consult-icon-box">💬</div>
              <div className="consult-info">
                <strong>
                  Chat Now{" "}
                  {selectedFormat === "chat" && (
                    <span className="active-tag-inline">● Selected</span>
                  )}
                </strong>
                <span>₹{chatRatePerMin}/min &bull; Instant Session</span>
              </div>
              <span className="consult-arrow">
                {selectedFormat === "chat" ? "✓" : "→"}
              </span>
            </div>

            <div
              className={`consult-option-tile call ${selectedFormat === "call" ? "selected-tile" : ""}`}
              onClick={() => setSelectedFormat("call")}
              style={{ backgroundImage: `url(${callBg})` }}
            >
              <div className="consult-icon-box">📞</div>
              <div className="consult-info">
                <strong>
                  Voice Call{" "}
                  {selectedFormat === "call" && (
                    <span className="active-tag-inline">● Selected</span>
                  )}
                </strong>
                <span>₹{callRatePerMin}/min &bull; Talk in real time</span>
              </div>
              <span className="consult-arrow">
                {selectedFormat === "call" ? "✓" : "→"}
              </span>
            </div>

            <div className="secure-notice">
              Your conversations are private and secure.
            </div>

            {/* 2. Custom Time Duration Booker */}
            <div className="custom-duration-booker-box">
              <div className="booker-header-row">
                <span className="booker-label">Select Session Length</span>
                <span className="booker-active-badge">
                  {isPerMin
                    ? "Pay As You Go"
                    : `${selectedDuration} Minutes Fixed`}
                </span>
              </div>

              {/* Duration Chips Grid */}
              <div className="duration-chips-grid">
                <button
                  type="button"
                  className={`duration-chip per-min-chip ${isPerMin ? "active" : ""}`}
                  onClick={() => setSelectedDuration("per_min")}
                >
                  ⚡ Per Min
                </button>
                {[5, 10, 15, 30, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className={`duration-chip ${selectedDuration === mins ? "active" : ""}`}
                    onClick={() => setSelectedDuration(mins)}
                  >
                    {mins}m
                  </button>
                ))}
              </div>

              {/* Dynamic Price Calculation Summary */}
              <div className="pricing-calculation-strip">
                <div className="calc-row">
                  <span className="calc-desc">
                    {selectedFormat === "chat"
                      ? "Chat Rate"
                      : "Voice Call Rate"}
                    :
                  </span>
                  <span className="calc-rate">
                    {isPerMin
                      ? `₹${activeRate} / minute`
                      : `₹${activeRate} × ${selectedDuration} mins`}
                  </span>
                </div>
                <div className="calc-row total-row">
                  <strong>Total Payable:</strong>
                  <strong className="calc-total-highlight">
                    {isPerMin
                      ? `₹${activeRate}/min`
                      : `₹ ${totalCalculatedPrice.toLocaleString()}`}
                  </strong>
                </div>
              </div>

              {/* Mini Wallet Meter */}
              <div className="booker-wallet-strip">
                <span>
                  Wallet Balance:{" "}
                  <strong>₹ {walletBalance.toLocaleString()}</strong>
                </span>
                {walletBalance < minRequiredBalance && (
                  <button
                    type="button"
                    className="btn-booker-add-funds"
                    onClick={onRechargeWallet}
                  >
                    + Add Funds
                  </button>
                )}
              </div>

              {/* Book Action Button */}
              <button
                type="button"
                className="btn-book-session-submit"
                onClick={handleBookingTrigger}
              >
                {selectedFormat === "chat"
                  ? "💬 Start Chat Session"
                  : "📞 Start Voice Call"}{" "}
                &bull;{" "}
                {isPerMin
                  ? `₹${activeRate}/min`
                  : `₹ ${totalCalculatedPrice.toLocaleString()}`}
              </button>
            </div>
          </div>

          {/* Ratings & Reviews Card */}
          <div
            className="profile-section-card rating-breakdown-card"
            style={{ backgroundImage: `url(${ratingCardBg})` }}
          >
            <div className="rating-card-header-flex">
              <h2>Ratings &amp; Reviews</h2>
            </div>
            <p className="sub-caption">
              Based on verified client consultations
            </p>
            <div className="rating-score-row">
              <div className="big-score">
                <span>{liveAverageRating}</span>
                <div className="score-stars">★★★★★</div>
                <small>{totalWrittenReviews} reviews</small>
              </div>

              <div className="score-bars">
                {[5, 4, 3, 2, 1].map((star) => (
                  <div key={star} className="bar-row">
                    <span>{star} ★</span>
                    <div className="bar">
                      <div
                        className="fill"
                        style={{
                          width: `${totalWrittenReviews > 0 ? (ratingCounts[star] / totalWrittenReviews) * 100 : 0}%`,
                        }}
                      ></div>
                    </div>
                    <span className="count-num">{ratingCounts[star]}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Why Consult Card */}
          <div
            className="why-consult-card"
            style={{ backgroundImage: `url(${whyConsultBg})` }}
          >
            <h3>Why Consult {astrologer.name}?</h3>
            <ul className="why-list">
              <li>
                <div>
                  <strong>Personalized Guidance</strong>
                  <p>Tailored insights for your unique journey.</p>
                </div>
              </li>
              <li>
                <div>
                  <strong>Vedic Expertise</strong>
                  <p>Rooted in authentic scriptures.</p>
                </div>
              </li>
              <li>
                <div>
                  <strong>Practical Solutions</strong>
                  <p>Ancient wisdom for modern life.</p>
                </div>
              </li>
              <li>
                <div>
                  <strong>Safe &amp; Confidential</strong>
                  <p>Your privacy and trust always come first.</p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Review Modal */}
      {showAddReviewModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowAddReviewModal(false)}
        >
          <div
            className="review-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setShowAddReviewModal(false)}
            >
              &times;
            </button>
            <h3>Write a Review for {astrologer.name}</h3>

            <form onSubmit={handleAddReviewSubmit}>
              <div className="form-group">
                <label>Your Rating</label>
                <div className="interactive-star-picker">
                  {[1, 2, 3, 4, 5].map((starNum) => (
                    <span
                      key={starNum}
                      className={`picker-star ${starNum <= (hoverRating || newRating) ? "active" : ""}`}
                      onMouseEnter={() => setHoverRating(starNum)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setNewRating(starNum)}
                    >
                      ★
                    </span>
                  ))}
                  <span className="rating-label-text">
                    ({hoverRating || newRating}/5)
                  </span>
                </div>
              </div>

              <div className="form-group">
                <label>Your Review</label>
                <textarea
                  rows="4"
                  placeholder="Share details of your experience..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  required
                ></textarea>
              </div>

              <button
                type="submit"
                className="btn-submit-review"
                disabled={isSubmittingReview}
              >
                {isSubmittingReview ? "Submitting..." : "Submit Review"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
