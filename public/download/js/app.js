import {
  auth,
  db,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  collection,
  doc,
  getDoc,
  setDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  increment,
  callBackendApi,
  FALLBACK_TUTORS,
  FALLBACK_COMMUNITIES
} from "./firebase.js";
import { loadCbtQuestions, saveCbtResult, getLocalCbtResults, renderCbtView } from "./cbt.js";
import { renderHomeView, renderTutorsView } from "./views-home.js";
import { renderLiveClassesView, openLiveRoomOverlay } from "./views-live.js";
import { renderConnectView, detachActiveChatListener } from "./views-connect.js";
import { renderPersonalView, openPostTaskModal, openNotificationsModal } from "./views-personal.js";
import { renderLandingView, renderDownloadView, triggerWindowsDownload } from "./views-landing.js";
import { esc, ICONS, showToast } from "./ui.js";

const NAV_ITEMS = [
  { id: "home", label: "Home", icon: ICONS.home },
  { id: "tutors", label: "Tutors", icon: ICONS.tutors },
  { id: "live", label: "Live", icon: ICONS.live },
  { id: "connect", label: "Connect", icon: ICONS.connect },
  { id: "personal", label: "Personal", icon: ICONS.personal }
];

const JOINED_STORAGE_KEY = "slaty_pwa_joined_communities";

function loadJoinedCommunityIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(JOINED_STORAGE_KEY) || '["comm_1"]');
    if (Array.isArray(raw)) return new Set(raw);
  } catch {}
  return new Set(["comm_1"]);
}

function isLaunchedAsApp() {
  try {
    if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
    if (window.matchMedia?.("(display-mode: window-controls-overlay)").matches) return true;
    if (window.matchMedia?.("(display-mode: minimal-ui)").matches) return true;
  } catch {}
  if (window.navigator.standalone === true) return true;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "app") return true;
  } catch {}
  return false;
}

function initialUnauthView() {
  const p = window.location.pathname.replace(/\/+$/, "").toLowerCase();
  if (p === "/download/iphone") return "download-iphone";
  if (p === "/download/windows") return "download-windows";
  if (p === "/download/android") return "download-android";
  if (p === "/download/login" || isLaunchedAsApp()) return "auth";
  return "landing";
}

const state = {
  authReady: false,
  isStandalone: isLaunchedAsApp(),
  appInstalled: false,
  unauthView: initialUnauthView(),
  windowsDownloadStarted: false,
  authMode: "login",
  user: null,
  tab: "home",
  isOffline: !navigator.onLine,
  installPromptEvent: null,
  tutors: [...FALLBACK_TUTORS],
  liveClasses: [],
  communities: [...FALLBACK_COMMUNITIES],
  joinedCommunityIds: loadJoinedCommunityIds(),
  privateChats: [],
  sessions: [],
  complaints: [],
  notifications: [],
  cbtResults: [],
  tutorFilters: { query: "", subject: "All", level: "All Levels", sort: "rating" },
  liveFilter: "all",
  liveSearch: "",
  connectSubTab: "communities",
  activeCommunityId: null,
  activeCommunityName: "",
  activePrivateChatId: null,
  personalSubTab: "overview",
  cbtOpen: false,
  cbt: { mode: "subjects", subject: "Biology", questions: [], currentIndex: 0, answers: {}, secondsRemaining: 900, score: 0, total: 0 }
};

let unsubs = [];
let cbtTimer = null;
let initialLiveClassesLoaded = false;
let knownLiveClassIds = new Set();
let initialCommunitiesLoaded = false;
const lastCommMsgTimes = new Map();

function stopCbtTimer() {
  if (cbtTimer) {
    clearInterval(cbtTimer);
    cbtTimer = null;
  }
}

function clearDataListeners() {
  unsubs.forEach((u) => {
    try { u(); } catch {}
  });
  unsubs = [];
  detachActiveChatListener();
}

function persistJoined() {
  try {
    localStorage.setItem(JOINED_STORAGE_KEY, JSON.stringify(Array.from(state.joinedCommunityIds)));
  } catch {}
}

function maybeBrowserNotify(title, body, targetUrl) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  if (!document.hidden) return;
  navigator.serviceWorker?.ready
    .then((reg) => {
      reg.showNotification(title, {
        body,
        icon: "/download/icons/icon-192.png",
        badge: "/download/icons/icon-192.png",
        data: { url: targetUrl }
      });
    })
    .catch(() => {});
}

function isInInteractiveFocus() {
  if (state.cbtOpen && state.cbt.mode === "quiz") return true;
  if (state.tab === "connect" && (state.activeCommunityId || state.activePrivateChatId)) return true;
  const active = document.activeElement;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return true;
  return false;
}

function softRender() {
  if (isInInteractiveFocus()) return;
  render();
}

function attachDataListeners(user) {
  clearDataListeners();
  initialLiveClassesLoaded = false;
  knownLiveClassIds = new Set();
  initialCommunitiesLoaded = false;
  lastCommMsgTimes.clear();

  // Tutors
  unsubs.push(
    onSnapshot(collection(db, "tutors"), (snap) => {
      if (!snap.empty) {
        state.tutors = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        softRender();
      }
    }, () => {})
  );

  // Live Classes (deleted docs disappear immediately)
  unsubs.push(
    onSnapshot(collection(db, "live_classes"), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      state.liveClasses = list;

      if (!initialLiveClassesLoaded) {
        knownLiveClassIds = new Set(list.map((c) => c.id));
        initialLiveClassesLoaded = true;
      } else {
        list.forEach((lc) => {
          if (!knownLiveClassIds.has(lc.id) && lc.tutorId !== user.id) {
            const msg = `${lc.tutorName || "Tutor"} ${lc.isLive ? "started" : "scheduled"} ${lc.title}.`;
            state.notifications.unshift({
              id: `live_${lc.id}`,
              title: lc.isLive ? "Live Class Now" : "New Upcoming Class",
              message: msg,
              type: "live",
              timestamp: Date.now()
            });
            showToast(`New live class: ${lc.title}`);
            maybeBrowserNotify("New Slaty Live Class", msg, "/?tab=live");
          }
        });
        knownLiveClassIds = new Set(list.map((c) => c.id));
      }
      softRender();
    }, () => {})
  );

  // Communities
  unsubs.push(
    onSnapshot(collection(db, "communities"), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (list.length > 0) state.communities = list;

      if (!initialCommunitiesLoaded) {
        list.forEach((c) => {
          if (c.lastMessageTime) lastCommMsgTimes.set(c.id, Number(c.lastMessageTime));
        });
        initialCommunitiesLoaded = true;
      } else {
        list.forEach((c) => {
          const msgTime = Number(c.lastMessageTime || 0);
          const prev = lastCommMsgTimes.get(c.id) || 0;
          if (msgTime > prev) {
            lastCommMsgTimes.set(c.id, msgTime);
            const isJoined = state.joinedCommunityIds.has(c.id);
            const isMe = c.lastSenderId === user.id;
            const isViewing = state.tab === "connect" && state.activeCommunityId === c.id;
            if (isJoined && !isMe && c.lastMessage && !isViewing) {
              const notifBody = `${c.lastSenderName || "Member"}: ${c.lastMessage}`;
              state.notifications.unshift({
                id: c.lastMessageId || `comm_${c.id}_${msgTime}`,
                title: c.name,
                message: notifBody,
                type: "community",
                communityId: c.id,
                timestamp: msgTime
              });
              showToast(`${c.name} — ${notifBody}`);
              maybeBrowserNotify(c.name, notifBody, `/?tab=connect&community=${encodeURIComponent(c.id)}`);
            }
          }
        });
      }
      softRender();
    }, () => {})
  );

  // Private chats for this student
  unsubs.push(
    onSnapshot(
      query(collection(db, "privateChats"), where("participants", "array-contains", user.id)),
      (snap) => {
        state.privateChats = snap.docs.map((d) => {
          const data = d.data();
          const otherId = (data.participants || []).find((p) => p !== user.id) || "";
          const otherName =
            data.participantNames?.[otherId] ||
            data.otherUserName ||
            "Tutor";
          return {
            id: d.id,
            otherUserId: otherId,
            otherUserName: otherName,
            lastMessage: data.lastMessage || "",
            lastMessageTime: data.lastMessageTime ? new Date(Number(data.lastMessageTime)).toLocaleDateString() : ""
          };
        });
        render();
      },
      () => {}
    )
  );

  // Booked 1-on-1 Tutor Sessions
  unsubs.push(
    onSnapshot(
      query(collection(db, "tutor_sessions"), where("studentId", "==", user.id)),
      (snap) => {
        state.sessions = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => Number(b.createdAtMillis || 0) - Number(a.createdAtMillis || 0));
        softRender();
      },
      () => {}
    )
  );

  // Complaints
  unsubs.push(
    onSnapshot(
      query(collection(db, "complaints"), where("studentId", "==", user.id)),
      (snap) => {
        state.complaints = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
        softRender();
      },
      () => {}
    )
  );

  // CBT Results (remote + local)
  state.cbtResults = getLocalCbtResults(user.id);
  unsubs.push(
    onSnapshot(
      query(collection(db, "users", user.id, "results"), orderBy("createdAt", "desc")),
      (snap) => {
        if (!snap.empty) {
          state.cbtResults = snap.docs.map((d) => d.data());
          softRender();
        }
      },
      () => {}
    )
  );
}

const ctx = {
  render,
  openLanding(push = true) {
    state.unauthView = "landing";
    if (push && window.location.pathname !== "/download") {
      window.history.pushState({}, "", "/download");
    }
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  },
  openDownload(platform, push = true) {
    const viewMap = {
      windows: { view: "download-windows", path: "/download/windows" },
      android: { view: "download-android", path: "/download/android" },
      iphone: { view: "download-iphone", path: "/download/iphone" }
    };
    const target = viewMap[platform] || viewMap.iphone;
    state.unauthView = target.view;
    if (push && window.location.pathname !== target.path) {
      window.history.pushState({}, "", target.path);
    }
    if (platform === "windows" && !state.installPromptEvent) {
      triggerWindowsDownload(state);
    }
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  },
  openAuth(mode = "login", push = true) {
    state.authMode = mode;
    state.unauthView = "auth";
    if (push && window.location.pathname !== "/download/login") {
      window.history.pushState({}, "", "/download/login");
    }
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  },
  setTab(tab) {
    state.cbtOpen = false;
    stopCbtTimer();
    if (tab !== "connect") detachActiveChatListener();
    state.tab = tab;
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  },
  openCbt() {
    state.cbtOpen = true;
    state.cbt.mode = "subjects";
    render();
  },
  closeCbt() {
    stopCbtTimer();
    state.cbtOpen = false;
    render();
  },
  stopCbtTimer,
  async startCbt(subject) {
    stopCbtTimer();
    state.cbt = { mode: "loading", subject, questions: [], currentIndex: 0, answers: {}, secondsRemaining: 900, score: 0, total: 0 };
    render();
    const qs = await loadCbtQuestions(subject, 15);
    state.cbt = { mode: "quiz", subject, questions: qs, currentIndex: 0, answers: {}, secondsRemaining: 900, score: 0, total: qs.length };
    cbtTimer = setInterval(() => {
      state.cbt.secondsRemaining -= 1;
      const pill = document.getElementById("cbt-timer-pill");
      if (pill) {
        const s = Math.max(0, state.cbt.secondsRemaining);
        pill.textContent = `⏱ ${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
      }
      if (state.cbt.secondsRemaining <= 0) ctx.submitCbt();
    }, 1000);
    render();
  },
  async submitCbt() {
    stopCbtTimer();
    const { questions, answers, subject } = state.cbt;
    let score = 0;
    questions.forEach((q, idx) => {
      if (answers[idx] === q.correctIndex) score += 1;
    });
    const total = questions.length;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
    state.cbt.score = score;
    state.cbt.total = total;
    state.cbt.mode = "result";
    const result = {
      subject,
      score,
      totalQuestions: total,
      percentage,
      date: new Date().toLocaleDateString()
    };
    state.cbtResults = [result, ...state.cbtResults];
    await saveCbtResult(state.user?.id, result);
    render();
  },
  joinCommunity(id) {
    if (!state.joinedCommunityIds.has(id)) {
      state.joinedCommunityIds.add(id);
      persistJoined();
      setDoc(doc(db, "communities", id), { memberCount: increment(1) }, { merge: true }).catch(() => {});
    }
    render();
  },
  leaveCommunity(id) {
    state.joinedCommunityIds.delete(id);
    persistJoined();
    render();
  },
  openCommunityChat(id, autoJoin = false) {
    if (autoJoin) ctx.joinCommunity(id);
    const found = state.communities.find((c) => c.id === id);
    state.tab = "connect";
    state.connectSubTab = "communities";
    state.activePrivateChatId = null;
    state.activeCommunityId = id;
    state.activeCommunityName = found?.name || "Study Community";
    render();
  },
  async openPrivateChatWithTutor(tutor) {
    const ids = [state.user.id, tutor.id].sort();
    const chatId = `${ids[0]}_${ids[1]}`;
    await setDoc(
      doc(db, "privateChats", chatId),
      {
        id: chatId,
        participants: ids,
        participantNames: { [state.user.id]: state.user.name, [tutor.id]: tutor.name },
        updatedAt: Date.now()
      },
      { merge: true }
    );
    state.tab = "connect";
    state.connectSubTab = "private";
    state.activeCommunityId = null;
    state.activePrivateChatId = chatId;
    render();
  },
  openPostTaskModal() {
    openPostTaskModal(state);
  },
  async joinLiveClass(session) {
    await openLiveRoomOverlay(session, state.user, () => render());
  },
  async verifyPaystackReference(reference, sessionId, fee) {
    const resp = await callBackendApi("/api/paystack/verify", { reference });
    if (!resp?.status) throw new Error(resp?.message || "Payment verification failed.");
    const now = Date.now();
    await setDoc(
      doc(db, "tutor_sessions", sessionId),
      {
        isPaid: true,
        paymentStatus: "PAID",
        paymentReference: reference,
        paidAtMillis: now,
        fee,
        status: "CONFIRMED",
        updatedAtMillis: now
      },
      { merge: true }
    );
    localStorage.removeItem("slaty_pending_paystack_session");
    showToast("Payment verified! Your 1-on-1 session and chat are unlocked.");
  },
  async triggerInstall() {
    const evt = state.installPromptEvent;
    if (!evt) return;
    evt.prompt();
    const choice = await evt.userChoice.catch(() => null);
    if (choice?.outcome === "accepted") {
      showToast("Slaty Student installed!");
    }
    state.installPromptEvent = null;
    render();
  },
  async logout() {
    clearDataListeners();
    stopCbtTimer();
    await signOut(auth);
    state.user = null;
    state.unauthView = state.isStandalone ? "auth" : "landing";
    if (!state.isStandalone && window.location.pathname !== "/download") {
      window.history.pushState({}, "", "/download");
    }
    state.cbtOpen = false;
    state.activeCommunityId = null;
    state.activePrivateChatId = null;
    render();
  }
};

function renderAuthScreen(root) {
  const isSignup = state.authMode === "signup";
  root.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card">
        ${
          state.isStandalone
            ? ""
            : `<div class="auth-back-row">
                <button type="button" class="auth-back-btn" id="auth-back-landing-btn">${ICONS.back}<span>Back to Install Page</span></button>
              </div>`
        }
        <div class="auth-brand">
          <img src="/download/icons/slaty-logo.png" alt="Slaty logo" />
          <div>
            <h1>Slaty Student</h1>
            <span>Progressive Web App</span>
          </div>
        </div>
        <p class="auth-subtitle">Sign in with your Slaty account to join live classes, book verified tutors, practice CBT mocks offline, and chat in study communities.</p>

        <div class="auth-mode-tabs">
          <button type="button" class="auth-mode-tab ${!isSignup ? "active" : ""}" id="auth-tab-login">Sign In</button>
          <button type="button" class="auth-mode-tab ${isSignup ? "active" : ""}" id="auth-tab-signup">Create Account</button>
        </div>

        <form id="auth-form" class="form-stack">
          <div id="auth-error-box" class="auth-error" style="display:none"></div>
          ${
            isSignup
              ? `<div class="field"><label for="auth-name">Full Name</label><input id="auth-name" class="input" required placeholder="e.g., Adaeze Chukwu" /></div>`
              : ""
          }
          <div class="field"><label for="auth-email">Email Address</label><input id="auth-email" class="input" type="email" required placeholder="you@example.com" autocomplete="email" /></div>
          <div class="field"><label for="auth-pass">Password</label><input id="auth-pass" class="input" type="password" required minlength="6" placeholder="••••••••" autocomplete="${isSignup ? "new-password" : "current-password"}" /></div>
          ${!isSignup ? `<div style="text-align:right"><button type="button" class="btn-link" id="auth-forgot-btn">Forgot password?</button></div>` : ""}
          <button type="submit" class="btn btn-primary btn-block" id="auth-submit-btn">${isSignup ? "Create Student Account" : "Sign In to Slaty"}</button>
        </form>

        <div class="auth-divider">or</div>
        <button type="button" class="btn btn-secondary btn-block" id="auth-google-btn">Continue with Google</button>
        ${state.installPromptEvent ? `<button type="button" class="btn btn-outline-mint btn-block" style="margin-top:12px" id="auth-install-btn">${ICONS.download} Install Slaty App</button>` : ""}
        <p class="auth-footer-note">Works smoothly on mobile & desktop browsers. Add to your home screen for the full app experience.</p>
      </div>
    </div>
  `;

  const errBox = root.querySelector("#auth-error-box");
  const showErr = (msg) => {
    errBox.textContent = msg;
    errBox.style.display = "block";
  };

  root.querySelector("#auth-back-landing-btn")?.addEventListener("click", () => {
    ctx.openLanding();
  });
  root.querySelector("#auth-tab-login")?.addEventListener("click", () => {
    state.authMode = "login";
    render();
  });
  root.querySelector("#auth-tab-signup")?.addEventListener("click", () => {
    state.authMode = "signup";
    render();
  });
  root.querySelector("#auth-install-btn")?.addEventListener("click", () => ctx.triggerInstall());

  root.querySelector("#auth-forgot-btn")?.addEventListener("click", async () => {
    const email = root.querySelector("#auth-email").value.trim();
    if (!email) {
      showErr("Enter your email address first to receive a password reset link.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      showToast("Password reset link sent to your email.");
    } catch (err) {
      showErr(err.message || "Could not send reset email.");
    }
  });

  root.querySelector("#auth-google-btn")?.addEventListener("click", async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      showErr(err.message || "Google sign-in was cancelled or blocked.");
    }
  });

  root.querySelector("#auth-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = root.querySelector("#auth-submit-btn");
    const email = root.querySelector("#auth-email").value.trim();
    const password = root.querySelector("#auth-pass").value;
    btn.disabled = true;
    errBox.style.display = "none";
    try {
      if (isSignup) {
        const name = root.querySelector("#auth-name").value.trim();
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
        await setDoc(
          doc(db, "users", cred.user.uid),
          {
            id: cred.user.uid,
            name,
            username: name.toLowerCase().replace(/\s+/g, "_"),
            email,
            role: "student",
            institution: "University of Lagos",
            academicLevel: "Undergraduate",
            createdAt: Date.now()
          },
          { merge: true }
        );
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      showErr(err.message || "Authentication failed. Please check your details.");
      btn.disabled = false;
    }
  });
}

function render() {
  const root = document.getElementById("app");
  if (!root) return;

  if (!state.authReady) return;
  if (!state.user) {
    if (state.unauthView === "download-iphone") {
      renderDownloadView(root, state, ctx, "iphone");
    } else if (state.unauthView === "download-windows") {
      renderDownloadView(root, state, ctx, "windows");
    } else if (state.unauthView === "download-android") {
      renderDownloadView(root, state, ctx, "android");
    } else if (state.unauthView === "auth") {
      renderAuthScreen(root);
    } else {
      renderLandingView(root, state, ctx);
    }
    return;
  }

  const notifCount = state.notifications.length;
  const pageTitle = state.cbtOpen
    ? "CBT Mock Practice"
    : NAV_ITEMS.find((n) => n.id === state.tab)?.label || "Slaty";

  root.innerHTML = `
    <div class="app-shell">
      <aside class="nav-rail" aria-label="Primary navigation">
        <div class="rail-brand">
          <img src="/download/icons/slaty-logo.png" alt="Slaty logo" />
          <div><strong>Slaty</strong><small>Student PWA</small></div>
        </div>
        ${NAV_ITEMS.map(
          (item) => `
          <button type="button" class="rail-item ${!state.cbtOpen && state.tab === item.id ? "active" : ""}" data-nav="${item.id}">
            ${item.icon}<span>${item.label}</span>
          </button>`
        ).join("")}
        <button type="button" class="rail-item ${state.cbtOpen ? "active" : ""}" id="rail-cbt-btn">
          ${ICONS.quiz}<span>CBT Practice</span>
        </button>
        <div class="rail-spacer"></div>
        ${state.installPromptEvent ? `<button type="button" class="btn btn-outline-mint btn-sm btn-block" id="rail-install-btn">${ICONS.download} Install App</button>` : ""}
        <button type="button" class="rail-item" id="rail-logout-btn">${ICONS.logout}<span>Sign Out</span></button>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <img src="/download/icons/slaty-logo.png" alt="" class="topbar-logo" />
            <div class="topbar-title-wrap">
              <div class="topbar-title">${esc(pageTitle)}</div>
              <div class="topbar-sub">Slaty Student • ${state.isOffline ? "Offline Mode" : "Live Sync"}</div>
            </div>
          </div>
          <div class="topbar-actions">
            ${state.installPromptEvent ? `<button type="button" class="icon-btn" id="top-install-btn" aria-label="Install app" title="Install Slaty">${ICONS.download}</button>` : ""}
            <button type="button" class="icon-btn" id="top-notif-btn" aria-label="Notifications">
              ${ICONS.bell}
              ${notifCount > 0 ? `<span class="badge-dot">${notifCount > 9 ? "9+" : notifCount}</span>` : ""}
            </button>
          </div>
        </header>

        ${state.isOffline ? `<div class="offline-banner">You are offline. Cached CBT quizzes and saved content remain available.</div>` : ""}
        ${
          state.installPromptEvent && state.tab === "home" && !state.cbtOpen
            ? `<div class="install-banner">
                <div><strong>Install Slaty Student</strong><span>Quick launch & offline CBT practice from your home screen.</span></div>
                <button type="button" class="btn btn-primary btn-sm" id="banner-install-btn">Install</button>
              </div>`
            : ""
        }

        <main id="page-content" class="page-container"></main>
      </div>

      <nav class="bottom-nav" aria-label="Mobile navigation">
        ${NAV_ITEMS.map(
          (item) => `
          <button type="button" class="bnav-item ${!state.cbtOpen && state.tab === item.id ? "active" : ""}" data-nav="${item.id}">
            ${item.icon}<span>${item.label}</span>
          </button>`
        ).join("")}
      </nav>
    </div>
  `;

  root.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.setTab(btn.dataset.nav));
  });
  root.querySelector("#rail-cbt-btn")?.addEventListener("click", () => ctx.openCbt());
  root.querySelector("#rail-logout-btn")?.addEventListener("click", () => ctx.logout());
  root.querySelector("#top-notif-btn")?.addEventListener("click", () => openNotificationsModal(state));
  root.querySelector("#top-install-btn")?.addEventListener("click", () => ctx.triggerInstall());
  root.querySelector("#rail-install-btn")?.addEventListener("click", () => ctx.triggerInstall());
  root.querySelector("#banner-install-btn")?.addEventListener("click", () => ctx.triggerInstall());

  const pageEl = root.querySelector("#page-content");
  if (state.cbtOpen) {
    renderCbtView(pageEl, state, ctx);
  } else if (state.tab === "home") {
    renderHomeView(pageEl, state, ctx);
  } else if (state.tab === "tutors") {
    renderTutorsView(pageEl, state, ctx);
  } else if (state.tab === "live") {
    renderLiveClassesView(pageEl, state, ctx);
  } else if (state.tab === "connect") {
    renderConnectView(pageEl, state, ctx);
  } else if (state.tab === "personal") {
    renderPersonalView(pageEl, state, ctx);
  }
}

function handleQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get("tab");
  const open = params.get("open");
  const comm = params.get("community");
  const ref = params.get("reference") || params.get("trxref");

  if (tab && NAV_ITEMS.some((n) => n.id === tab)) state.tab = tab;
  if (open === "cbt") state.cbtOpen = true;
  if (comm) {
    state.tab = "connect";
    state.activeCommunityId = comm;
  }
  if (ref && state.user) {
    const pending = JSON.parse(localStorage.getItem("slaty_pending_paystack_session") || "null");
    if (pending && pending.reference === ref) {
      ctx.verifyPaystackReference(ref, pending.sessionId, pending.fee).catch(() => {});
    }
  }
}

// Register Service Worker & install prompt
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/download/sw.js", { scope: "/download/" }).catch(() => {});
  });
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "OPEN_URL" && event.data.url) {
      const target = new URL(event.data.url, window.location.origin);
      window.history.replaceState({}, "", target.pathname + target.search);
      handleQueryParams();
      render();
    }
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.installPromptEvent = e;
  render();
});

window.addEventListener("appinstalled", () => {
  state.appInstalled = true;
  state.installPromptEvent = null;
  showToast("Slaty Student installed! Launch it or tap Start Using Slaty whenever you're ready.");
  render();
});

window.addEventListener("popstate", () => {
  if (!state.user) {
    state.unauthView = initialUnauthView();
    render();
  }
});

window.addEventListener("online", () => {
  state.isOffline = false;
  render();
});
window.addEventListener("offline", () => {
  state.isOffline = true;
  render();
});

const bootAuthFallbackTimer = setTimeout(() => {
  if (!state.authReady) {
    state.authReady = true;
    render();
  }
}, 4000);

onAuthStateChanged(auth, async (fUser) => {
  clearTimeout(bootAuthFallbackTimer);
  state.authReady = true;
  if (!fUser) {
    clearDataListeners();
    state.user = null;
    render();
    return;
  }

  let profile = {
    id: fUser.uid,
    name: fUser.displayName || (fUser.email || "Student").split("@")[0],
    email: fUser.email || "",
    phone: "",
    institution: "University of Lagos",
    faculty: "Science",
    department: "Computer Science",
    academicLevel: "Undergraduate"
  };

  try {
    const snap = await getDoc(doc(db, "users", fUser.uid));
    if (snap.exists()) {
      profile = { ...profile, ...snap.data(), id: fUser.uid };
    }
  } catch {
    // Use auth profile when offline
  }

  state.user = profile;
  handleQueryParams();
  attachDataListeners(profile);
  render();
});
