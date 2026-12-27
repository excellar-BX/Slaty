import { esc, ICONS, showToast } from "./ui.js";

const APPLE_ICON = `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z"/></svg>`;

const WINDOWS_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.5 10.5 4.4v6.9H3V5.5zm8.6-1.2L21 3v8.3h-9.4V4.3zM3 12.6h7.5v6.9L3 18.4v-5.8zm8.6 0H21V21l-9.4-1.3v-7.1z"/></svg>`;

const ANDROID_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.6 9.48 19.44 6.3a.5.5 0 0 0-.86-.5l-1.88 3.25a11.4 11.4 0 0 0-9.4 0L5.42 5.8a.5.5 0 0 0-.86.5l1.84 3.18A10.1 10.1 0 0 0 2 17.5h20a10.1 10.1 0 0 0-4.4-8.02zM8.5 14a1.15 1.15 0 1 1 0-2.3 1.15 1.15 0 0 1 0 2.3zm7 0a1.15 1.15 0 1 1 0-2.3 1.15 1.15 0 0 1 0 2.3z"/></svg>`;

const ANDROID_PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.AbasifrekeEyo.slaty";

const SHARE_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>`;

const CHECK_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;

function isIosDevice() {
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isSafariBrowser() {
  const ua = navigator.userAgent || "";
  return /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Android/.test(ua);
}

function getAppUrl() {
  return `${window.location.origin}/download`;
}

function getAppLaunchUrl() {
  return `${window.location.origin}/download?mode=app`;
}

function downloadWindowsShortcut() {
  const launchUrl = getAppLaunchUrl();
  const shortcutContent = `[InternetShortcut]\r\nURL=${launchUrl}\r\nIconIndex=0\r\n`;
  const blob = new Blob([shortcutContent], { type: "application/octet-stream" });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = "Slaty Student.url";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(blobUrl);
  }, 500);
}

function copyTextFallback(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
  }
  try {
    const input = document.createElement("textarea");
    input.value = text;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand("copy");
    input.remove();
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export function renderLandingView(root, state, ctx) {
  root.innerHTML = `
    <div class="landing-page">
      <header class="landing-header">
        <div class="landing-brand">
          <img src="/download/icons/slaty-logo.png" alt="Slaty logo" />
          <div>
            <strong>Slaty Student</strong>
            <span>Web &amp; Desktop App</span>
          </div>
        </div>
      </header>

      <main class="landing-main">
        <section class="landing-hero">
          <div class="landing-eyebrow">LIVE CLASSES • VERIFIED TUTORS • CBT PRACTICE</div>
          <h1>Install Slaty Student on your device</h1>
          <p class="landing-subtitle">
            Install once for instant access to live video classes, verified tutors, offline CBT mock exams, and study communities. Login only opens when you are ready to start using Slaty.
          </p>

          <div class="install-cta-grid">
            <button type="button" class="install-cta-btn iphone" id="install-iphone-btn">
              <span class="install-cta-icon">${APPLE_ICON}</span>
              <span class="install-cta-copy">
                <strong>Install for iPhone users</strong>
                <small>Go to iPhone install &amp; setup</small>
              </span>
            </button>

            <button type="button" class="install-cta-btn windows" id="install-windows-btn">
              <span class="install-cta-icon">${WINDOWS_ICON}</span>
              <span class="install-cta-copy">
                <strong>Install for Windows</strong>
                <small>${state.installPromptEvent ? "One-click Windows download" : "Go to Windows download"}</small>
              </span>
            </button>

            <a class="install-cta-btn android" id="install-android-btn" href="${ANDROID_PLAY_STORE_URL}" target="_blank" rel="noopener noreferrer">
              <span class="install-cta-icon">${ANDROID_ICON}</span>
              <span class="install-cta-copy">
                <strong>Install for Android</strong>
                <small>Download on Google Play</small>
              </span>
            </a>
          </div>

          <div class="landing-auth-row">
            <button type="button" class="btn btn-outline-mint" id="landing-start-btn">Start Using Slaty</button>
          </div>
        </section>

        <section class="landing-features" aria-label="Student features">
          <article class="landing-feature-card">
            <div class="landing-feature-icon mint">${ICONS.live}</div>
            <h3>Live Video Classes</h3>
            <p>Join real-time tutor sessions with simultaneous open-mic discussion and live chat.</p>
          </article>
          <article class="landing-feature-card">
            <div class="landing-feature-icon lavender">${ICONS.tutors}</div>
            <h3>Verified Tutors</h3>
            <p>Discover tutors by subject and academic level, then book 1-on-1 study sessions.</p>
          </article>
          <article class="landing-feature-card">
            <div class="landing-feature-icon yellow">${ICONS.quiz}</div>
            <h3>Offline CBT Practice</h3>
            <p>Practice timed Biology and Mathematics mock exams even when your connection drops.</p>
          </article>
          <article class="landing-feature-card">
            <div class="landing-feature-icon mint">${ICONS.connect}</div>
            <h3>Study Communities</h3>
            <p>Collaborate with classmates in subject channels and keep up with instant updates.</p>
          </article>
        </section>
      </main>

      <footer class="landing-footer">
        <span>Slaty Student • Works on iPhone, iPad, Windows, Android, and desktop browsers</span>
      </footer>
    </div>
  `;

  root.querySelector("#install-iphone-btn")?.addEventListener("click", () => {
    ctx.openDownload("iphone");
  });
  root.querySelector("#install-windows-btn")?.addEventListener("click", () => {
    ctx.openDownload("windows");
  });
  root.querySelector("#landing-start-btn")?.addEventListener("click", () => ctx.openAuth("login"));
}

async function runNativeInstallPrompt(state, ctx, successToast) {
  const evt = state.installPromptEvent;
  if (!evt) return false;
  try {
    evt.prompt();
    const choice = await evt.userChoice.catch(() => null);
    state.installPromptEvent = null;
    if (choice?.outcome === "accepted") {
      state.appInstalled = true;
      showToast(successToast);
      ctx.render();
      return true;
    }
  } catch {
    state.installPromptEvent = null;
  }
  ctx.render();
  return false;
}

export function renderDownloadView(root, state, ctx, platform) {
  const isWindows = platform === "windows";
  const isAndroid = platform === "android";
  const appUrl = getAppUrl();
  const onIos = isIosDevice();
  const onSafari = isSafariBrowser();

  if (isAndroid) {
    root.innerHTML = `
      <div class="landing-page">
        <header class="landing-header">
          <div class="landing-brand">
            <img src="/download/icons/slaty-logo.png" alt="Slaty logo" />
            <div>
              <strong>Slaty Student</strong>
              <span>Android Install</span>
            </div>
          </div>
        </header>

        <main class="download-main">
          <div class="download-card">
            <div class="auth-back-row">
              <button type="button" class="auth-back-btn" id="dl-back-btn">${ICONS.back}<span>Back to Install Page</span></button>
            </div>

            <div class="download-hero-row">
              <div class="download-platform-icon android">${ANDROID_ICON}</div>
              <div>
                <div class="download-status-pill done">
                  ${CHECK_ICON}
                  <span>Available on Google Play</span>
                </div>
                <h1>Install for Android</h1>
              </div>
            </div>

            <p class="download-lead">
              Get the official Slaty Student app on Google Play for live video classes, verified tutors, CBT mock exams, and study communities.
            </p>

            <div class="download-primary-actions">
              <a class="btn btn-primary btn-block" id="android-play-store-btn" href="${ANDROID_PLAY_STORE_URL}" target="_blank" rel="noopener noreferrer">${ICONS.download} Download on Google Play</a>
              <button type="button" class="btn btn-outline-mint btn-block" id="android-copy-link-btn">Copy Google Play Link</button>
            </div>

            <div class="download-footer-actions">
              <button type="button" class="btn btn-secondary btn-block" id="dl-start-using-btn">Start Using Slaty</button>
            </div>
          </div>
        </main>
      </div>
    `;

    root.querySelector("#dl-back-btn")?.addEventListener("click", () => ctx.openLanding());
    root.querySelector("#dl-start-using-btn")?.addEventListener("click", () => ctx.openAuth("login"));
    root.querySelector("#android-copy-link-btn")?.addEventListener("click", async () => {
      const ok = await copyTextFallback(ANDROID_PLAY_STORE_URL);
      showToast(ok ? "Google Play link copied!" : "Copy this URL: " + ANDROID_PLAY_STORE_URL, !ok);
    });
    return;
  }

  if (isWindows) {
    const hasNativePrompt = Boolean(state.installPromptEvent);
    const statusText = state.appInstalled
      ? "Installed — ready to launch"
      : state.windowsDownloadStarted
        ? "Download started — Slaty Student.url"
        : hasNativePrompt
          ? "Ready for direct Windows install"
          : "Ready to download for Windows";

    root.innerHTML = `
      <div class="landing-page">
        <header class="landing-header">
          <div class="landing-brand">
            <img src="/download/icons/slaty-logo.png" alt="Slaty logo" />
            <div>
              <strong>Slaty Student</strong>
              <span>Windows Download</span>
            </div>
          </div>
        </header>

        <main class="download-main">
          <div class="download-card">
            <div class="auth-back-row">
              <button type="button" class="auth-back-btn" id="dl-back-btn">${ICONS.back}<span>Back to Install Page</span></button>
            </div>

            <div class="download-hero-row">
              <div class="download-platform-icon windows">${WINDOWS_ICON}</div>
              <div>
                <div class="download-status-pill ${state.appInstalled || state.windowsDownloadStarted ? "done" : ""}">
                  ${state.appInstalled || state.windowsDownloadStarted ? CHECK_ICON : ""}
                  <span>${esc(statusText)}</span>
                </div>
                <h1>Install for Windows</h1>
              </div>
            </div>

            <p class="download-lead">
              ${hasNativePrompt
                ? "Click below to install Slaty Student directly as a standalone Windows app, or download the desktop shortcut file. Login opens only when you start using the app."
                : "Your Windows shortcut file (<strong>Slaty Student.url</strong>) saves directly to your Desktop for 1-click access. Double-click it anytime you are ready to sign in and start learning."}
            </p>

            <div class="download-primary-actions">
              ${hasNativePrompt
                ? `<button type="button" class="btn btn-primary btn-block" id="win-native-install-btn">${ICONS.download} Install Slaty Student on Windows</button>`
                : ""}
              <button type="button" class="btn ${hasNativePrompt ? "btn-outline-mint" : "btn-primary"} btn-block" id="win-shortcut-dl-btn">
                ${ICONS.download} ${state.windowsDownloadStarted ? "Download Windows Shortcut Again" : "Download Slaty Student for Windows"}
              </button>
            </div>

            <ol class="install-step-list">
              <li>
                <span class="install-step-num">1</span>
                <div>
                  <strong>Save the download</strong>
                  <span>Keep <strong>Slaty Student.url</strong> on your Desktop or pin it for instant launch.</span>
                </div>
              </li>
              <li>
                <span class="install-step-num">2</span>
                <div>
                  <strong>Optional: Full standalone Windows app</strong>
                  <span>Open <span class="install-url-inline">${esc(appUrl)}</span> in <strong>Chrome</strong> or <strong>Microsoft Edge</strong> and click the <strong>Install</strong> icon in the address bar.</span>
                </div>
              </li>
              <li>
                <span class="install-step-num">3</span>
                <div>
                  <strong>Launch when you're ready</strong>
                  <span>Opening the shortcut or Start Menu icon takes you straight to Sign In.</span>
                </div>
              </li>
            </ol>

            <div class="download-footer-actions">
              <button type="button" class="btn btn-secondary btn-block" id="dl-start-using-btn">Start Using Slaty</button>
            </div>
          </div>
        </main>
      </div>
    `;

    root.querySelector("#dl-back-btn")?.addEventListener("click", () => ctx.openLanding());
    root.querySelector("#dl-start-using-btn")?.addEventListener("click", () => ctx.openAuth("login"));
    root.querySelector("#win-native-install-btn")?.addEventListener("click", () => {
      runNativeInstallPrompt(state, ctx, "Slaty Student installed! Launch it or tap Start Using Slaty whenever you're ready.");
    });
    root.querySelector("#win-shortcut-dl-btn")?.addEventListener("click", () => {
      triggerWindowsDownload(state);
      ctx.render();
    });
    return;
  }

  // iPhone / iPad Download & Install Page
  const safariNotice = onIos && !onSafari
    ? `<div class="install-notice">You are using a non-Safari browser on iPhone/iPad. Tap <strong>Copy Install Link</strong> below and open it in <strong>Safari</strong> to finish installing.</div>`
    : `<div class="install-notice mint">Slaty Student installs straight from <strong>Safari</strong> onto your iPhone or iPad Home Screen — no App Store download required.</div>`;

  root.innerHTML = `
    <div class="landing-page">
      <header class="landing-header">
        <div class="landing-brand">
          <img src="/download/icons/slaty-logo.png" alt="Slaty logo" />
          <div>
            <strong>Slaty Student</strong>
            <span>iPhone &amp; iPad Install</span>
          </div>
        </div>
      </header>

      <main class="download-main">
        <div class="download-card">
          <div class="auth-back-row">
            <button type="button" class="auth-back-btn" id="dl-back-btn">${ICONS.back}<span>Back to Install Page</span></button>
          </div>

          <div class="download-hero-row">
            <div class="download-platform-icon iphone">${APPLE_ICON}</div>
            <div>
              <div class="download-status-pill done">
                ${CHECK_ICON}
                <span>Ready to install on iPhone</span>
              </div>
              <h1>Install for iPhone users</h1>
            </div>
          </div>

          ${safariNotice}

          <ol class="install-step-list">
            <li>
              <span class="install-step-num">1</span>
              <div>
                <strong>Open this page in Safari</strong>
                <span>Visit <span class="install-url-inline">${esc(appUrl)}</span> in Safari on your iPhone or iPad.</span>
              </div>
            </li>
            <li>
              <span class="install-step-num">2</span>
              <div>
                <strong>Tap the Share button</strong>
                <span class="install-inline-row">Tap ${SHARE_ICON} at the bottom toolbar of Safari.</span>
              </div>
            </li>
            <li>
              <span class="install-step-num">3</span>
              <div>
                <strong>Select "Add to Home Screen"</strong>
                <span>Scroll down, tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>. Launching the Slaty icon takes you straight to Sign In.</span>
              </div>
            </li>
          </ol>

          <div class="download-primary-actions">
            <button type="button" class="btn btn-primary btn-block" id="iphone-copy-link-btn">Copy Safari Install Link</button>
          </div>

          <div class="download-footer-actions">
            <button type="button" class="btn btn-secondary btn-block" id="dl-start-using-btn">Start Using Slaty</button>
          </div>
        </div>
      </main>
    </div>
  `;

  root.querySelector("#dl-back-btn")?.addEventListener("click", () => ctx.openLanding());
  root.querySelector("#dl-start-using-btn")?.addEventListener("click", () => ctx.openAuth("login"));
  root.querySelector("#iphone-copy-link-btn")?.addEventListener("click", async () => {
    const ok = await copyTextFallback(appUrl);
    showToast(ok ? "Install link copied! Open it in Safari." : "Copy this URL: " + appUrl, !ok);
  });
}

export function triggerWindowsDownload(state) {
  downloadWindowsShortcut();
  state.windowsDownloadStarted = true;
  showToast("Downloading Slaty Student.url for Windows...");
}
