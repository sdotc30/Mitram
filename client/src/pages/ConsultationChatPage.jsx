import React, { useState, useEffect, useRef } from "react";
import io from "socket.io-client";
import "./ConsultationChatPage.css";
import logoImg from "../assets/logo.png";
import { useAuth } from "../AuthContext";

export default function ConsultationChatPage({
  session,
  walletBalance = 500,
  setWalletBalance,
  onBack,
  onOpenSidebar,
  onOpenAuth,
  onRechargeWallet,
  userProfile,
  onViewAstrologerProfile,
  onEndSession,
  setIsDetailsModalOpen,
}) {
  const { currentUser, logout } = useAuth();

  // Astrologer and session state
  const [astrologer, setAstrologer] = useState(null);
  const [sessionConfig, setSessionConfig] = useState(null);
  const [isLoadingAstrologer, setIsLoadingAstrologer] = useState(true);

  // Persistent Timestamps
  const [startTime, setStartTime] = useState(null);
  const billedMinutesRef = useRef(0);
  const socketRef = useRef(null);

  // Header dropdown state
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileDropdownRef = useRef(null);

  // Timer States
  const [secondsElapsed, setSecondsElapsed] = useState(0); // Pay As You Go
  const [secondsRemaining, setSecondsRemaining] = useState(900); // Fixed Slot
  const [isWarningActive, setIsWarningActive] = useState(false);
  const [warningMessage, setWarningMessage] = useState("");
  const [isSessionEnded, setIsSessionEnded] = useState(false);
  const [showEndConfirmModal, setShowEndConfirmModal] = useState(false);

  // Chat Messaging States
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState("");
  const [isAstrologerTyping, setIsAstrologerTyping] = useState(false);
  const messagesEndRef = useRef(null);

  // 1. Resolve and Fetch Astrologer Data from Props, Storage, or Backend
  useEffect(() => {
    let isMounted = true;

    async function resolveAstrologerDetails() {
      setIsLoadingAstrologer(true);

      let activeSessionData = session;

      if (!activeSessionData) {
        try {
          const cachedSession = sessionStorage.getItem(
            "mitram_active_chat_session",
          );
          if (cachedSession) {
            activeSessionData = JSON.parse(cachedSession);
          }
        } catch (e) {
          console.error("Error reading cached chat session:", e);
        }
      }

      if (!activeSessionData) {
        if (isMounted) {
          setIsLoadingAstrologer(false);
        }
        return;
      }

      // Ensure persistent startTime exists across browser tab switches
      const sessionStartTime = activeSessionData.startTime || Date.now();
      activeSessionData.startTime = sessionStartTime;
      billedMinutesRef.current = activeSessionData.billedMinutes || 0;

      sessionStorage.setItem(
        "mitram_active_chat_session",
        JSON.stringify(activeSessionData),
      );

      if (activeSessionData.name && activeSessionData.price_per_min) {
        if (isMounted) {
          setAstrologer(activeSessionData);
          setSessionConfig(activeSessionData);
          setStartTime(sessionStartTime);
          initializeGreetingMessage(activeSessionData.name);
          setIsLoadingAstrologer(false);
        }
        return;
      }

      const astroId = activeSessionData.id || activeSessionData.astrologerId;
      if (astroId) {
        try {
          const res = await fetch(
            `http://localhost:5000/api/astrologers/${astroId}`,
          );
          if (res.ok) {
            const dbAstro = await res.json();
            const combined = { ...dbAstro, ...activeSessionData };
            if (isMounted) {
              setAstrologer(combined);
              setSessionConfig(combined);
              setStartTime(sessionStartTime);
              initializeGreetingMessage(combined.name);
            }
          }
        } catch (err) {
          console.error("Failed to fetch astrologer from backend:", err);
        } finally {
          if (isMounted) setIsLoadingAstrologer(false);
        }
      } else {
        if (isMounted) setIsLoadingAstrologer(false);
      }
    }

    resolveAstrologerDetails();

    return () => {
      isMounted = false;
    };
  }, [session]);

  const initializeGreetingMessage = (astroName) => {
    setMessages([
      {
        id: 1,
        sender: "astrologer",
        text: `Namaste 🙏\nI'm ${astroName}. How can I guide you today?`,
        time: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);
  };

  // 2. Real-Time Socket.io Connection Setup
  useEffect(() => {
    if (!astrologer) return;

    const astroId = astrologer.id || astrologer.astrologerId || 1;
    const roomId = `consultation_room_${astroId}`;

    const socket = io("http://localhost:5000", {
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      socket.emit("join_session", {
        roomId,
        user: {
          id: currentUser?.uid || "guest_user",
          name: getUserDisplayName(),
          role: "user",
        },
      });
    });

    socket.on("receive_message", (payload) => {
      if (payload.senderRole === "astrologer") {
        setIsAstrologerTyping(false);
        setMessages((prev) => [
          ...prev,
          {
            id: payload.id || Date.now(),
            sender: "astrologer",
            text: payload.messageText,
            time:
              payload.timestamp ||
              new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
          },
        ]);
      }
    });

    socket.on("session_ended", () => {
      setIsSessionEnded(true);
    });

    return () => {
      socket.disconnect();
    };
  }, [astrologer]);

  // Auto-scroll chat feed
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isAstrologerTyping]);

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

  const isPerMinute =
    sessionConfig?.isPerMinute ?? sessionConfig?.duration === "per_min";
  const ratePerMin =
    sessionConfig?.ratePerMin || Number(astrologer?.price_per_min) || 25;
  const fixedDurationMins =
    typeof sessionConfig?.duration === "number" ? sessionConfig.duration : 15;

  // 3. Continuous Wall-Clock Timer & Background Billing Engine
  useEffect(() => {
    if (isSessionEnded || !astrologer || !startTime) return;

    const tick = () => {
      const now = Date.now();
      const totalSecElapsed = Math.max(0, Math.floor((now - startTime) / 1000));

      if (isPerMinute) {
        // --- PAY AS YOU GO MODEL ---
        setSecondsElapsed(totalSecElapsed);
        const elapsedMins = Math.floor(totalSecElapsed / 60);

        if (elapsedMins > billedMinutesRef.current) {
          const diffMins = elapsedMins - billedMinutesRef.current;
          const costToDeduct = diffMins * ratePerMin;

          billedMinutesRef.current = elapsedMins;

          try {
            const cached = JSON.parse(
              sessionStorage.getItem("mitram_active_chat_session") || "{}",
            );
            cached.billedMinutes = elapsedMins;
            sessionStorage.setItem(
              "mitram_active_chat_session",
              JSON.stringify(cached),
            );
          } catch (e) {}

          if (typeof setWalletBalance === "function") {
            setWalletBalance((currBal) => {
              const newBal = Math.max(0, currBal - costToDeduct);
              localStorage.setItem("mitram_wallet_balance", String(newBal));
              return newBal;
            });
          } else {
            const currentCached = Number(
              localStorage.getItem("mitram_wallet_balance") || walletBalance,
            );
            const newBal = Math.max(0, currentCached - costToDeduct);
            localStorage.setItem("mitram_wallet_balance", String(newBal));
          }

          fetch("http://localhost:5000/api/wallet/recharge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: currentUser?.email || "guest@mitram.com",
              amount: -costToDeduct,
              paymentMethod: "consultation_per_min",
            }),
          }).catch(() => {});
        }

        if (walletBalance <= ratePerMin && walletBalance > 0) {
          setIsWarningActive(true);
          setWarningMessage(
            `Low balance! You have enough for only 1 minute remaining.`,
          );
        } else if (walletBalance <= 0) {
          setIsSessionEnded(true);
          setIsWarningActive(false);
        } else {
          setIsWarningActive(false);
        }
      } else {
        // --- FIXED TIME SLOT MODEL ---
        const totalSlotSec = fixedDurationMins * 60;
        const remaining = Math.max(0, totalSlotSec - totalSecElapsed);
        setSecondsRemaining(remaining);

        if (remaining <= 0) {
          setIsSessionEnded(true);
          setIsWarningActive(false);
        } else if (remaining <= 60) {
          setIsWarningActive(true);
          setWarningMessage(
            `Only 1 minute remaining in your booked consultation!`,
          );
        } else {
          setIsWarningActive(false);
        }
      }
    };

    tick();
    const interval = setInterval(tick, 1000);

    return () => clearInterval(interval);
  }, [
    isSessionEnded,
    astrologer,
    startTime,
    isPerMinute,
    ratePerMin,
    fixedDurationMins,
    walletBalance,
    currentUser,
    setWalletBalance,
  ]);

  const formatTime = (totalSeconds) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, "0")} : ${secs.toString().padStart(2, "0")}`;
  };

  // Send Message Handler
  const handleSendMessage = (e) => {
    e?.preventDefault();
    if (!inputText.trim() || isSessionEnded) return;

    const text = inputText.trim();
    const time = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const userMsg = {
      id: Date.now(),
      sender: "user",
      text: text,
      time: time,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");

    const astroId = astrologer?.id || astrologer?.astrologerId || 1;
    const roomId = `consultation_room_${astroId}`;

    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit("send_message", {
        roomId,
        senderId: currentUser?.uid || "guest_user",
        senderName: getUserDisplayName(),
        senderRole: "user",
        messageText: text,
      });
    }
  };

  const handleEndConsultation = () => {
    setIsSessionEnded(true);
    setShowEndConfirmModal(false);

    const astroId = astrologer?.id || astrologer?.astrologerId || 1;
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit("end_session", {
        roomId: `consultation_room_${astroId}`,
      });
    }

    sessionStorage.removeItem("mitram_active_chat_session");
  };

  const handleFinishSession = () => {
    sessionStorage.removeItem("mitram_active_chat_session");
    if (onEndSession) {
      onEndSession();
    } else {
      onBack();
    }
  };

  const getUserDisplayName = () => {
    if (userProfile?.displayName) return userProfile.displayName;
    if (!currentUser) return "";
    if (currentUser.isAnonymous) return "Guest User";
    if (currentUser.displayName) return currentUser.displayName;
    if (currentUser.email) {
      const username = currentUser.email.split("@")[0];
      return username.charAt(0).toUpperCase() + username.slice(1);
    }
    return "User";
  };

  const getUserInitial = () => {
    const name = getUserDisplayName();
    return name ? name.charAt(0).toUpperCase() : "U";
  };

  if (isLoadingAstrologer) {
    return (
      <div className="consultation-chat-page">
        <div className="profile-loading-screen">
          <div className="spinner"></div>
          <p>Connecting to secure consultation room...</p>
        </div>
      </div>
    );
  }

  if (!astrologer) {
    return (
      <div className="consultation-chat-page">
        <div className="profile-loading-screen">
          <h2>No Active Consultation Found</h2>
          <p>
            Please select an astrologer from the directory to start a
            consultation.
          </p>
          <button
            className="btn-modal-finish"
            style={{ maxWidth: "240px", marginTop: "1rem" }}
            onClick={onBack}
          >
            Browse Astrologers &rarr;
          </button>
        </div>
      </div>
    );
  }

  // Exact regex pattern matching digits + optional plus sign
  const expMatch = String(astrologer.experience || "").match(/\d+\+?/);
  const displayExp = expMatch ? `${expMatch[0]} Yrs` : "8+ Yrs";

  // Prevent duplicate "Years years" in biography
  const cleanBio = astrologer.bio
    ? astrologer.bio.replace(
        /(\d+\+?)\s*(?:years?|yrs?)\s+(?:years?|yrs?)/gi,
        "$1 years",
      )
    : `A certified Vedic astrologer with over ${expMatch ? expMatch[0] : "8+"} years of experience, specializing in career, relationships, and spiritual life guidance through detailed horoscope analysis and practical remedies.`;

  const specialtiesList =
    Array.isArray(astrologer.expertise) && astrologer.expertise.length > 0
      ? astrologer.expertise
      : Array.isArray(astrologer.categories) && astrologer.categories.length > 0
        ? astrologer.categories
        : ["Vedic Astrology", "Kundli Analysis", "Life Guidance"];

  return (
    <div className="consultation-chat-page">
      {/* 1. TOP SITE HEADER */}
      <header className="chat-site-header">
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
          <button onClick={onBack} className="nav-link-btn active">
            Consultations
          </button>
          <button
            onClick={() =>
              onViewAstrologerProfile && onViewAstrologerProfile(astrologer.id)
            }
            className="nav-link-btn"
          >
            Astrologers
          </button>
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

          {/* User Profile Dropdown */}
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

      {/* 2. CHAT WORKSPACE (2-COLUMN GRID) */}
      <div className="chat-workspace-grid">
        {/* LEFT COLUMN: ASTROLOGER OVERVIEW CARD */}
        <aside className="chat-astrologer-sidebar-card">
          <div className="astro-card-ornament top-left" />
          <div className="astro-card-ornament top-right" />
          <div className="astro-card-ornament bottom-left" />
          <div className="astro-card-ornament bottom-right" />

          <div className="astro-avatar-wrapper">
            <img
              src={astrologer.image}
              alt={astrologer.name}
              className="astro-avatar-img"
            />
            <span className="online-indicator-dot" />
          </div>

          <div className="astro-meta-header">
            <h3>
              {astrologer.name} <span className="verified-gold-tick">✓</span>
            </h3>
            <span className="astro-specialty-title">
              {astrologer.category ||
                (astrologer.categories && astrologer.categories[0]) ||
                "Vedic Astrologer"}
            </span>
            <div className="astro-status-badge">
              <span className="pulsing-green-dot" /> Online &bull; In
              Consultation
            </div>
          </div>

          <div className="astro-stats-quick-row">
            <div className="quick-stat-box">
              <strong>★ {astrologer.rating || "4.9"}</strong>
              <small>({astrologer.reviews_count || "100+"} Reviews)</small>
            </div>
            <div className="quick-stat-box">
              <strong>
                {astrologer.consultationsCount ||
                  astrologer.reviews_count ||
                  "100+"}
              </strong>
              <small>Consultations</small>
            </div>
            <div className="quick-stat-box">
              <strong>{displayExp}</strong>
              <small>Experience</small>
            </div>
          </div>

          <div className="astro-section-block">
            <h4>Specialties</h4>
            <div className="specialties-chips-list">
              {specialtiesList.map((spec, i) => (
                <span key={i} className="spec-chip">
                  {spec}
                </span>
              ))}
            </div>
          </div>

          <div className="astro-section-block">
            <h4>About</h4>
            <p className="astro-bio-text">{cleanBio}</p>
          </div>

          <button
            type="button"
            className="btn-view-full-profile-link"
            onClick={() =>
              onViewAstrologerProfile && onViewAstrologerProfile(astrologer.id)
            }
          >
            <span>📖 View Full Profile</span>
            <span>&rarr;</span>
          </button>
        </aside>

        {/* RIGHT COLUMN: ACTIVE CHAT WINDOW */}
        <main className="chat-window-container">
          {/* TOP SESSION BANNER */}
          <div className="session-banner-strip">
            {/* Wallet Meter */}
            <div className="session-banner-item wallet-meter">
              <div className="banner-icon-circle">🪙</div>
              <div className="banner-item-info">
                <span className="item-label">Wallet Balance</span>
                <strong className="item-value">
                  ₹ {walletBalance.toLocaleString()}
                </strong>
              </div>
            </div>

            {/* Timer Meter */}
            <div
              className={`session-banner-item timer-meter ${isWarningActive ? "warning-pulse" : ""}`}
            >
              <div className="banner-icon-circle">⏱️</div>
              <div className="banner-item-info">
                <span className="item-label">
                  {isPerMinute ? "Session Duration" : "Session Time Remaining"}
                </span>
                <strong className="item-value timer-display">
                  {isPerMinute
                    ? formatTime(secondsElapsed)
                    : formatTime(secondsRemaining)}{" "}
                  min
                </strong>
              </div>
            </div>

            {/* End Consultation Button */}
            <button
              type="button"
              className="btn-end-consultation-strip"
              onClick={() => setShowEndConfirmModal(true)}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                <line x1="12" y1="2" x2="12" y2="12" />
              </svg>
              <span>End Consultation</span>
            </button>
          </div>

          {/* WARNING BANNER NOTIFICATION */}
          {isWarningActive && (
            <div className="chat-warning-banner-bar">
              <span className="warning-text">⚠️ {warningMessage}</span>
              {isPerMinute && (
                <button
                  type="button"
                  className="btn-quick-recharge-warning"
                  onClick={onRechargeWallet}
                >
                  + Recharge Wallet
                </button>
              )}
            </div>
          )}

          {/* CHAT MESSAGES SCROLL AREA */}
          <div className="chat-messages-scroll-area">
            <div className="chat-date-pill">Today</div>

            {messages.map((msg) => (
              <div key={msg.id} className={`chat-bubble-row ${msg.sender}`}>
                {msg.sender === "astrologer" && (
                  <img
                    src={astrologer.image}
                    alt={astrologer.name}
                    className="chat-sender-avatar"
                  />
                )}
                <div className={`chat-bubble ${msg.sender}`}>
                  <p className="bubble-text">{msg.text}</p>
                  <div className="bubble-footer">
                    <span className="bubble-time">{msg.time}</span>
                    {msg.sender === "user" && (
                      <span className="read-ticks">✓✓</span>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {isAstrologerTyping && (
              <div className="chat-bubble-row astrologer typing-row">
                <img
                  src={astrologer.image}
                  alt={astrologer.name}
                  className="chat-sender-avatar"
                />
                <div className="chat-bubble astrologer typing-bubble">
                  <div className="typing-dot" />
                  <div className="typing-dot" />
                  <div className="typing-dot" />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* CHAT INPUT FORM */}
          <form className="chat-bottom-input-bar" onSubmit={handleSendMessage}>
            <button
              type="button"
              className="chat-attach-btn"
              title="Add Attachment"
              disabled={isSessionEnded}
            >
              +
            </button>

            <input
              type="text"
              placeholder={
                isSessionEnded
                  ? "This consultation has ended."
                  : "Type a message..."
              }
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isSessionEnded}
              className="chat-text-input"
            />

            <button
              type="button"
              className="chat-emoji-btn"
              title="Insert Emoji"
              disabled={isSessionEnded}
            >
              😊
            </button>

            <button
              type="submit"
              className="btn-chat-send"
              disabled={!inputText.trim() || isSessionEnded}
              aria-label="Send message"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            </button>
          </form>
        </main>
      </div>

      {/* 3. CONFIRM END CONSULTATION MODAL */}
      {showEndConfirmModal && (
        <div
          className="chat-modal-overlay"
          onClick={() => setShowEndConfirmModal(false)}
        >
          <div className="chat-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3>End Consultation?</h3>
            <p>
              Are you sure you want to conclude your active session with{" "}
              {astrologer.name}?
            </p>
            <div className="modal-actions-row">
              <button
                type="button"
                className="btn-modal-cancel"
                onClick={() => setShowEndConfirmModal(false)}
              >
                Continue Chat
              </button>
              <button
                type="button"
                className="btn-modal-confirm-end"
                onClick={handleEndConsultation}
              >
                Yes, End Session
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. SESSION COMPLETED SUMMARY MODAL */}
      {isSessionEnded && (
        <div className="chat-modal-overlay">
          <div className="chat-modal-card summary-card">
            <div className="summary-icon-circle">🙏</div>
            <h3>Consultation Completed</h3>
            <p>Thank you for consulting with {astrologer.name}.</p>

            <div className="session-stats-recap">
              <div className="recap-row">
                <span>Total Duration:</span>
                <strong>
                  {isPerMinute
                    ? `${Math.ceil(secondsElapsed / 60)} minutes`
                    : `${fixedDurationMins} minutes`}
                </strong>
              </div>
              <div className="recap-row">
                <span>Billing Rate:</span>
                <strong>₹{ratePerMin}/min</strong>
              </div>
              <div className="recap-row total">
                <span>Remaining Wallet Balance:</span>
                <strong>₹ {walletBalance.toLocaleString()}</strong>
              </div>
            </div>

            <button
              type="button"
              className="btn-modal-finish"
              onClick={handleFinishSession}
            >
              Return to Home &rarr;
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
