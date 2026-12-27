import { db, doc, setDoc, callBackendApi } from "./firebase.js";
import { esc, initials, formatNaira, ICONS, openModal, showToast } from "./ui.js";

const SUBJECT_FILTERS = ["All", "Mathematics", "Physics", "Chemistry", "Biology", "English", "Engineering"];
const LEVEL_FILTERS = ["All Levels", "Undergraduate", "JAMB/UTME", "Secondary (WAEC/NECO)", "Postgraduate"];

function renderTutorCard(tutor) {
  const subjects = Array.isArray(tutor.subjects) ? tutor.subjects.slice(0, 3) : [];
  return `
    <div class="card" style="display:flex;flex-direction:column;gap:12px">
      <div class="row">
        <div class="avatar">${esc(initials(tutor.name))}</div>
        <div class="col flex-1">
          <div class="row-between">
            <strong style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(tutor.name)}</strong>
            <span class="pill pill-yellow">${ICONS.star} ${Number(tutor.rating || 4.8).toFixed(1)}</span>
          </div>
          <span class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(tutor.specialization || "Verified Tutor")}</span>
        </div>
      </div>
      <div class="row-wrap">
        ${subjects.map((s) => `<span class="pill pill-lavender">${esc(s)}</span>`).join("")}
        <span class="pill pill-mint">${formatNaira(tutor.hourlyRate)}/hr</span>
      </div>
      <p class="muted" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(tutor.bio || "Verified Slaty academic tutor.")}</p>
      <div class="row-between">
        <span class="tiny">${esc(tutor.location || "Nigeria")} • ${Number(tutor.reviewsCount || 0)} reviews</span>
        <button type="button" class="btn btn-outline-mint btn-sm" data-open-tutor="${esc(tutor.id)}">View & Book</button>
      </div>
    </div>
  `;
}

export function openTutorBookingModal(tutor, state, ctx) {
  const user = state.user;
  const hasPaid = state.sessions.some(
    (s) => s.tutorId === tutor.id && s.isPaid && s.status !== "CANCELLED"
  );
  const subjects = Array.isArray(tutor.subjects) && tutor.subjects.length ? tutor.subjects : ["General"];
  const bodyHtml = `
    <div class="form-stack">
      <div class="row">
        <div class="avatar">${esc(initials(tutor.name))}</div>
        <div class="col flex-1">
          <strong style="font-size:16px">${esc(tutor.name)}</strong>
          <span class="muted">${esc(tutor.specialization || "")}</span>
          <span class="tiny">${ICONS.star} ${Number(tutor.rating || 4.8).toFixed(1)} • ${formatNaira(tutor.hourlyRate)} / hr</span>
        </div>
      </div>
      <p class="muted" style="line-height:1.5">${esc(tutor.bio || "Experienced tutor ready to help you excel.")}</p>
      ${hasPaid ? `<button type="button" class="btn btn-outline-mint btn-block" id="btn-msg-paid-tutor">Open 1-on-1 Chat with ${esc(tutor.name)}</button>` : ""}
      <div style="border-top:1px solid var(--border);padding-top:12px">
        <strong style="font-size:14px;display:block;margin-bottom:10px">Book a 1-on-1 Session (Paystack)</strong>
        <form id="book-tutor-form" class="form-stack">
          <div class="field">
            <label for="bk-subject">Subject</label>
            <select id="bk-subject" class="select">
              ${subjects.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("")}
            </select>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="bk-date">Date</label>
              <input id="bk-date" class="input" type="date" required />
            </div>
            <div class="field">
              <label for="bk-time">Time</label>
              <input id="bk-time" class="input" type="time" value="16:00" required />
            </div>
          </div>
          <div class="field">
            <label for="bk-notes">Notes (optional)</label>
            <input id="bk-notes" class="input" placeholder="Topics you want to cover..." />
          </div>
          <button type="submit" class="btn btn-primary btn-block" id="bk-submit-btn">
            Pay ${formatNaira(tutor.hourlyRate)} & Book Session
          </button>
          <p class="tiny" style="text-align:center">Secure Paystack checkout via Slaty server. Unlock direct messaging immediately after payment.</p>
        </form>
      </div>
    </div>
  `;

  openModal("Tutor Profile & Booking", bodyHtml, (modalBody, close) => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    modalBody.querySelector("#bk-date").value = tomorrow;

    modalBody.querySelector("#btn-msg-paid-tutor")?.addEventListener("click", () => {
      close();
      ctx.openPrivateChatWithTutor(tutor);
    });

    modalBody.querySelector("#book-tutor-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = modalBody.querySelector("#bk-submit-btn");
      btn.disabled = true;
      btn.textContent = "Initializing Paystack...";
      try {
        const subject = modalBody.querySelector("#bk-subject").value;
        const dateVal = modalBody.querySelector("#bk-date").value;
        const timeVal = modalBody.querySelector("#bk-time").value;
        const notes = modalBody.querySelector("#bk-notes").value.trim();
        const fee = Math.max(500, Number(tutor.hourlyRate || 3500));
        const reference = `SLATY_PWA_${Date.now()}_${Math.floor(Math.random() * 900 + 100)}`;
        const sessionId = `sess_${Date.now()}`;
        const startMillis = new Date(`${dateVal}T${timeVal}:00`).getTime() || Date.now() + 86400000;
        const roomCode = `slaty-1on1-${sessionId.slice(-6)}`;

        const sessionDoc = {
          id: sessionId,
          title: `1-on-1: ${subject}`,
          tutorId: tutor.id,
          tutorName: tutor.name,
          studentId: user.id,
          studentName: user.name,
          subject,
          notes,
          scheduledStartTimeMillis: startMillis,
          scheduledEndTimeMillis: startMillis + 3600000,
          scheduledDateLabel: dateVal,
          scheduledTimeLabel: timeVal,
          durationMinutes: 60,
          fee,
          tutorShareAmount: fee * 0.8,
          platformFeeAmount: fee * 0.2,
          status: "PENDING_PAYMENT",
          roomCode,
          isPaid: false,
          paymentReference: reference,
          paymentStatus: "PENDING",
          createdAtMillis: Date.now(),
          updatedAtMillis: Date.now()
        };

        await setDoc(doc(db, "tutor_sessions", sessionId), sessionDoc, { merge: true });
        localStorage.setItem("slaty_pending_paystack_session", JSON.stringify({ sessionId, reference, fee }));

        const resp = await callBackendApi("/api/paystack/initialize", {
          email: user.email,
          amountKobo: Math.round(fee * 100),
          reference,
          metadata: { sessionId, tutorId: tutor.id, subject }
        });

        const url = resp?.data?.authorization_url;
        if (!url) throw new Error("Missing Paystack checkout URL.");
        window.open(url, "_blank", "noopener,noreferrer");

        btn.disabled = false;
        btn.textContent = "I've Paid — Verify Payment";
        btn.type = "button";
        btn.onclick = async () => {
          btn.disabled = true;
          btn.textContent = "Verifying...";
          try {
            await ctx.verifyPaystackReference(reference, sessionId, fee);
            close();
          } catch (err) {
            showToast(err.message || "Payment not confirmed yet.", true);
            btn.disabled = false;
            btn.textContent = "Retry Verification";
          }
        };
      } catch (err) {
        showToast(err.message || "Could not start Paystack checkout.", true);
        btn.disabled = false;
        btn.textContent = `Pay ${formatNaira(tutor.hourlyRate)} & Book Session`;
      }
    });
  });
}

export function renderHomeView(container, state, ctx) {
  const firstName = (state.user?.name || "Student").split(" ")[0];
  const liveNowCount = state.liveClasses.filter((c) => c.isLive).length;
  const upcomingCount = state.liveClasses.length;
  const joinedCount = state.joinedCommunityIds.size;
  const featuredTutors = state.tutors.slice(0, 3);
  const featuredComms = state.communities.slice(0, 2);

  container.innerHTML = `
    <div class="hero-banner">
      <span class="hero-eyebrow">Slaty Student Portal</span>
      <h2>Welcome back, ${esc(firstName)}!</h2>
      <p>Join live classes with simultaneous voice & video, book verified tutors, practice offline CBT mocks, and stay connected with your study groups.</p>
      <div class="hero-actions">
        <button type="button" class="btn btn-primary" id="hero-cbt-btn">${ICONS.quiz} Start CBT Mock</button>
        <button type="button" class="btn btn-outline-mint" id="hero-live-btn">${ICONS.live} Live Classes (${upcomingCount})</button>
      </div>
    </div>

    <div class="grid-4">
      <div class="kpi-card">
        <span class="kpi-value" style="color:${liveNowCount > 0 ? "#ff7b7b" : "var(--mint)"}">${liveNowCount}</span>
        <span class="kpi-label">Live Now</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-value" style="color:var(--lavender)">${state.tutors.length}</span>
        <span class="kpi-label">Verified Tutors</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-value" style="color:var(--mint)">${joinedCount}</span>
        <span class="kpi-label">Study Groups</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-value" style="color:var(--yellow)">${state.cbtResults.length}</span>
        <span class="kpi-label">CBT Attempts</span>
      </div>
    </div>

    <div class="grid-4">
      <button type="button" class="quick-tile" id="qa-cbt">
        <span class="quick-icon" style="background:var(--mint-soft);color:var(--mint)">${ICONS.quiz}</span>
        <strong>CBT Mock</strong>
        <span>Offline past Qs</span>
      </button>
      <button type="button" class="quick-tile" id="qa-post-task">
        <span class="quick-icon" style="background:var(--lavender-soft);color:var(--lavender)">${ICONS.task}</span>
        <strong>Post Task</strong>
        <span>Hire a tutor</span>
      </button>
      <button type="button" class="quick-tile" id="qa-tutors">
        <span class="quick-icon" style="background:var(--yellow-soft);color:var(--yellow)">${ICONS.tutors}</span>
        <strong>Find Tutor</strong>
        <span>1-on-1 help</span>
      </button>
      <button type="button" class="quick-tile" id="qa-connect">
        <span class="quick-icon" style="background:var(--mint-soft);color:var(--mint)">${ICONS.connect}</span>
        <strong>Study Hub</strong>
        <span>Group chats</span>
      </button>
    </div>

    <div class="section-heading">
      <h3>Upcoming Live Classes</h3>
      <button type="button" class="btn-link" id="home-see-live">See all</button>
    </div>
    ${
      state.liveClasses.length === 0
        ? `<div class="empty-state"><h4>No live classes scheduled right now</h4><p>New classes scheduled by tutors will appear here instantly in real time.</p></div>`
        : `<div class="grid-2">${state.liveClasses
            .slice(0, 2)
            .map(
              (lc) => `
          <div class="card card-mint" style="display:flex;flex-direction:column;gap:10px">
            <div class="row-between">
              <span class="pill ${lc.isLive ? "pill-live" : "pill-lavender"}">${lc.isLive ? `<span class="pulse-dot"></span> LIVE NOW` : "Scheduled"}</span>
              <span class="tiny">${formatNaira(lc.fee)}</span>
            </div>
            <div>
              <strong style="font-size:15px">${esc(lc.title)}</strong>
              <p class="muted">${esc(lc.tutorName)} • ${esc(lc.subject)} • ${esc(lc.scheduledTime)}</p>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-join-class="${esc(lc.id)}">Join Classroom</button>
          </div>`
            )
            .join("")}</div>`
    }

    <div class="section-heading">
      <h3>Top Verified Tutors</h3>
      <button type="button" class="btn-link" id="home-see-tutors">Browse all</button>
    </div>
    <div class="grid-3">${featuredTutors.map(renderTutorCard).join("")}</div>

    <div class="section-heading">
      <h3>Study Communities</h3>
      <button type="button" class="btn-link" id="home-see-comms">Open Connect</button>
    </div>
    <div class="grid-2">
      ${featuredComms
        .map((c) => {
          const joined = state.joinedCommunityIds.has(c.id);
          return `
        <div class="card" style="display:flex;flex-direction:column;gap:8px">
          <div class="row-between">
            <strong style="font-size:15px">${esc(c.name)}</strong>
            <span class="pill ${joined ? "pill-mint" : "pill-lavender"}">${joined ? "Joined" : esc(c.category || "Group")}</span>
          </div>
          <p class="muted">${esc(c.description || "")}</p>
          <div class="row-between">
            <span class="tiny">${Number(c.memberCount || 1)} members</span>
            <button type="button" class="btn btn-outline-mint btn-sm" data-open-comm="${esc(c.id)}">${joined ? "Open Chat" : "Join & Chat"}</button>
          </div>
        </div>`;
        })
        .join("")}
    </div>
  `;

  container.querySelector("#hero-cbt-btn")?.addEventListener("click", () => ctx.openCbt());
  container.querySelector("#qa-cbt")?.addEventListener("click", () => ctx.openCbt());
  container.querySelector("#hero-live-btn")?.addEventListener("click", () => ctx.setTab("live"));
  container.querySelector("#home-see-live")?.addEventListener("click", () => ctx.setTab("live"));
  container.querySelector("#qa-tutors")?.addEventListener("click", () => ctx.setTab("tutors"));
  container.querySelector("#home-see-tutors")?.addEventListener("click", () => ctx.setTab("tutors"));
  container.querySelector("#qa-connect")?.addEventListener("click", () => ctx.setTab("connect"));
  container.querySelector("#home-see-comms")?.addEventListener("click", () => ctx.setTab("connect"));
  container.querySelector("#qa-post-task")?.addEventListener("click", () => ctx.openPostTaskModal());

  container.querySelectorAll("[data-open-tutor]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tutor = state.tutors.find((t) => t.id === btn.dataset.openTutor);
      if (tutor) openTutorBookingModal(tutor, state, ctx);
    });
  });

  container.querySelectorAll("[data-join-class]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lc = state.liveClasses.find((c) => c.id === btn.dataset.joinClass);
      if (lc) ctx.joinLiveClass(lc);
    });
  });

  container.querySelectorAll("[data-open-comm]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.openCommunityChat(btn.dataset.openComm, true));
  });
}

export function renderTutorsView(container, state, ctx) {
  const f = state.tutorFilters;
  const q = f.query.trim().toLowerCase();

  let list = state.tutors.filter((t) => {
    const matchQuery =
      !q ||
      String(t.name || "").toLowerCase().includes(q) ||
      String(t.specialization || "").toLowerCase().includes(q) ||
      String(t.bio || "").toLowerCase().includes(q) ||
      (t.subjects || []).some((s) => String(s).toLowerCase().includes(q));
    const matchSubject = f.subject === "All" || (t.subjects || []).includes(f.subject);
    const matchLevel =
      f.level === "All Levels" ||
      (t.academicLevels || []).includes(f.level);
    return matchQuery && matchSubject && matchLevel;
  });

  if (f.sort === "price") {
    list = [...list].sort((a, b) => Number(a.hourlyRate || 0) - Number(b.hourlyRate || 0));
  } else {
    list = [...list].sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
  }

  container.innerHTML = `
    <div class="row-between">
      <div>
        <h2 style="font-size:21px">Find a Verified Tutor</h2>
        <p class="muted">Compare ratings, subjects & hourly rates. Book securely with Paystack.</p>
      </div>
      <select id="tutor-sort-select" class="select" style="width:auto;min-width:140px;min-height:42px">
        <option value="rating" ${f.sort === "rating" ? "selected" : ""}>Highest Rated</option>
        <option value="price" ${f.sort === "price" ? "selected" : ""}>Lowest Price</option>
      </select>
    </div>

    <div class="search-bar">
      ${ICONS.tutors}
      <input id="tutor-search-input" type="search" placeholder="Search subject, course, or tutor name..." value="${esc(f.query)}" />
    </div>

    <div class="chip-row">
      ${SUBJECT_FILTERS.map(
        (sub) => `<button type="button" class="chip ${f.subject === sub ? "active" : ""}" data-sub-chip="${esc(sub)}">${esc(sub)}</button>`
      ).join("")}
    </div>

    <div class="chip-row">
      ${LEVEL_FILTERS.map(
        (lvl) => `<button type="button" class="chip ${f.level === lvl ? "active" : ""}" data-lvl-chip="${esc(lvl)}">${esc(lvl)}</button>`
      ).join("")}
    </div>

    ${
      list.length === 0
        ? `<div class="empty-state"><h4>No matching tutors</h4><p>Try clearing your filters or searching another subject.</p><button type="button" class="btn btn-outline-mint btn-sm" id="clear-tutor-filters">Clear Filters</button></div>`
        : `<div class="grid-3">${list.map(renderTutorCard).join("")}</div>`
    }
  `;

  const searchInput = container.querySelector("#tutor-search-input");
  searchInput?.addEventListener("input", () => {
    f.query = searchInput.value;
    ctx.render();
    const nextInput = document.querySelector("#tutor-search-input");
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
    }
  });

  container.querySelector("#tutor-sort-select")?.addEventListener("change", (e) => {
    f.sort = e.target.value;
    ctx.render();
  });

  container.querySelectorAll("[data-sub-chip]").forEach((btn) => {
    btn.addEventListener("click", () => {
      f.subject = btn.dataset.subChip;
      ctx.render();
    });
  });

  container.querySelectorAll("[data-lvl-chip]").forEach((btn) => {
    btn.addEventListener("click", () => {
      f.level = btn.dataset.lvlChip;
      ctx.render();
    });
  });

  container.querySelector("#clear-tutor-filters")?.addEventListener("click", () => {
    f.query = "";
    f.subject = "All";
    f.level = "All Levels";
    ctx.render();
  });

  container.querySelectorAll("[data-open-tutor]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tutor = state.tutors.find((t) => t.id === btn.dataset.openTutor);
      if (tutor) openTutorBookingModal(tutor, state, ctx);
    });
  });
}
