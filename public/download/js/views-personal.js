import { db, doc, setDoc } from "./firebase.js";
import { esc, initials, formatNaira, formatRelativeTime, ICONS, openModal, showToast } from "./ui.js";

export function openPostTaskModal(state) {
  openModal(
    "Post an Academic Task",
    `
    <form id="post-task-form" class="form-stack">
      <div class="field">
        <label for="tk-title">Task Title</label>
        <input id="tk-title" class="input" required placeholder="e.g., Fluid Mechanics Problem Set" />
      </div>
      <div class="grid-2">
        <div class="field">
          <label for="tk-course">Course / Subject</label>
          <input id="tk-course" class="input" required placeholder="e.g., MEG 305" />
        </div>
        <div class="field">
          <label for="tk-amount">Budget (₦)</label>
          <input id="tk-amount" class="input" type="number" min="500" step="100" value="5000" required />
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label for="tk-inst">Institution</label>
          <input id="tk-inst" class="input" value="${esc(state.user?.institution || "University of Lagos")}" required />
        </div>
        <div class="field">
          <label for="tk-deadline">Deadline</label>
          <input id="tk-deadline" class="input" placeholder="e.g., Tomorrow, 5 PM" required />
        </div>
      </div>
      <div class="field">
        <label for="tk-desc">Description</label>
        <textarea id="tk-desc" class="textarea" required placeholder="Describe what help you need from a verified tutor..."></textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Submit Task to Tutors</button>
    </form>
    `,
    (modalBody, close) => {
      modalBody.querySelector("#post-task-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const taskId = `task_${Date.now()}`;
        const payload = {
          id: taskId,
          title: modalBody.querySelector("#tk-title").value.trim(),
          courseCode: modalBody.querySelector("#tk-course").value.trim(),
          amount: Number(modalBody.querySelector("#tk-amount").value || 0),
          institution: modalBody.querySelector("#tk-inst").value.trim(),
          deadline: modalBody.querySelector("#tk-deadline").value.trim(),
          description: modalBody.querySelector("#tk-desc").value.trim(),
          studentId: state.user.id,
          studentName: state.user.name,
          faculty: state.user.faculty || "",
          department: state.user.department || "",
          learnerType: state.user.academicLevel || "Undergraduate",
          status: "PENDING",
          createdAt: Date.now()
        };
        try {
          await setDoc(doc(db, "tasks", taskId), payload);
          close();
          showToast("Task posted! Verified tutors can now accept it.");
        } catch (err) {
          showToast(err.message || "Could not post task.", true);
        }
      });
    }
  );
}

export function openNotificationsModal(state) {
  const items = state.notifications.filter((n) => {
    if (n.type === "community" && n.communityId) {
      return state.joinedCommunityIds.has(n.communityId);
    }
    return true;
  });
  const html =
    items.length === 0
      ? `<div class="empty-state"><h4>All caught up</h4><p>New live classes and joined community alerts appear here.</p></div>`
      : `<div class="form-stack">${items
          .map(
            (n) => `
        <div class="card">
          <div class="row-between" style="margin-bottom:4px">
            <strong style="font-size:14px">${esc(n.title)}</strong>
            <span class="pill ${n.type === "live" ? "pill-live" : "pill-mint"}">${esc(n.type || "alert")}</span>
          </div>
          <p class="muted">${esc(n.message)}</p>
          <span class="tiny">${formatRelativeTime(n.timestamp)}</span>
        </div>`
          )
          .join("")}</div>`;
  openModal("Notifications", html);
}

export function renderPersonalView(container, state, ctx) {
  const user = state.user;
  const sub = state.personalSubTab || "overview";

  container.innerHTML = `
    <div class="card card-mint">
      <div class="row-between" style="flex-wrap:wrap">
        <div class="row">
          <div class="avatar">${esc(initials(user.name))}</div>
          <div class="col">
            <strong style="font-size:18px">${esc(user.name)}</strong>
            <span class="muted">${esc(user.email)}</span>
            <span class="tiny">${esc(user.institution || "University of Lagos")} • ${esc(user.academicLevel || "Undergraduate")}</span>
          </div>
        </div>
        <div class="row-wrap">
          ${state.installPromptEvent ? `<button type="button" class="btn btn-outline-mint btn-sm" id="personal-install-btn">${ICONS.download} Install App</button>` : ""}
          <button type="button" class="btn btn-danger btn-sm" id="personal-logout-btn">${ICONS.logout} Sign Out</button>
        </div>
      </div>
    </div>

    <div class="subtabs subtabs-3">
      <button type="button" class="subtab ${sub === "overview" ? "active" : ""}" data-p-tab="overview">Sessions & CBT</button>
      <button type="button" class="subtab ${sub === "profile" ? "active" : ""}" data-p-tab="profile">Profile</button>
      <button type="button" class="subtab ${sub === "support" ? "active" : ""}" data-p-tab="support">Support</button>
    </div>

    ${
      sub === "overview"
        ? renderOverviewSub(state)
        : sub === "profile"
        ? renderProfileSub(user)
        : renderSupportSub(state)
    }
  `;

  container.querySelectorAll("[data-p-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.personalSubTab = btn.dataset.pTab;
      ctx.render();
    });
  });

  container.querySelector("#personal-install-btn")?.addEventListener("click", () => ctx.triggerInstall());
  container.querySelector("#personal-logout-btn")?.addEventListener("click", () => ctx.logout());

  container.querySelector("#btn-personal-post-task")?.addEventListener("click", () => openPostTaskModal(state));
  container.querySelector("#btn-personal-cbt")?.addEventListener("click", () => ctx.openCbt());
  container.querySelector("#btn-enable-web-notifs")?.addEventListener("click", async () => {
    if (!("Notification" in window)) {
      showToast("Browser notifications are not supported here.", true);
      return;
    }
    const perm = await Notification.requestPermission();
    showToast(perm === "granted" ? "Browser alerts enabled!" : "Notification permission denied.", perm !== "granted");
    ctx.render();
  });

  container.querySelectorAll("[data-join-session]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sess = state.sessions.find((s) => s.id === btn.dataset.joinSession);
      if (sess) ctx.joinLiveClass({ id: sess.id, title: sess.title, roomCode: sess.roomCode, tutorName: sess.tutorName });
    });
  });

  container.querySelectorAll("[data-verify-session]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const sess = state.sessions.find((s) => s.id === btn.dataset.verifySession);
      if (!sess) return;
      btn.disabled = true;
      btn.textContent = "Verifying...";
      try {
        await ctx.verifyPaystackReference(sess.paymentReference, sess.id, sess.fee);
      } catch (err) {
        showToast(err.message || "Payment not verified yet.", true);
        btn.disabled = false;
        btn.textContent = "Verify Payment";
      }
    });
  });

  container.querySelector("#profile-edit-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const updates = {
      name: container.querySelector("#pf-name").value.trim(),
      phone: container.querySelector("#pf-phone").value.trim(),
      institution: container.querySelector("#pf-inst").value.trim(),
      faculty: container.querySelector("#pf-faculty").value.trim(),
      department: container.querySelector("#pf-dept").value.trim(),
      academicLevel: container.querySelector("#pf-level").value
    };
    try {
      await setDoc(doc(db, "users", user.id), updates, { merge: true });
      Object.assign(state.user, updates);
      showToast("Profile updated & synced to Slaty!");
      ctx.render();
    } catch (err) {
      showToast(err.message || "Could not update profile.", true);
    }
  });

  container.querySelector("#support-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = `cmp_${Date.now()}`;
    const payload = {
      id,
      userId: user.id,
      studentId: user.id,
      studentName: user.name,
      category: container.querySelector("#sup-cat").value,
      subject: container.querySelector("#sup-sub").value.trim(),
      description: container.querySelector("#sup-desc").value.trim(),
      status: "OPEN",
      timestamp: Date.now()
    };
    try {
      await setDoc(doc(db, "complaints", id), payload, { merge: true });
      await setDoc(doc(db, "requests", id), payload, { merge: true }).catch(() => {});
      e.target.reset();
      showToast("Support ticket submitted!");
    } catch (err) {
      showToast(err.message || "Could not submit ticket.", true);
    }
  });
}

function renderOverviewSub(state) {
  const notifState = "Notification" in window ? Notification.permission : "unsupported";
  return `
    <div class="card">
      <div class="row-between" style="flex-wrap:wrap">
        <div>
          <strong style="font-size:15px">Instant Browser Alerts</strong>
          <p class="muted">Get notified about new live classes and joined community messages.</p>
        </div>
        ${
          notifState === "granted"
            ? `<span class="pill pill-mint">Enabled</span>`
            : notifState === "unsupported"
            ? `<span class="pill pill-yellow">Unavailable</span>`
            : `<button type="button" class="btn btn-outline-mint btn-sm" id="btn-enable-web-notifs">${ICONS.bell} Enable Alerts</button>`
        }
      </div>
    </div>

    <div class="section-heading">
      <h3>My 1-on-1 Sessions (${state.sessions.length})</h3>
      <button type="button" class="btn-link" id="btn-personal-post-task">+ Post Task</button>
    </div>
    ${
      state.sessions.length === 0
        ? `<div class="empty-state"><h4>No booked 1-on-1 sessions</h4><p>Browse verified tutors to schedule your first personalized class.</p></div>`
        : `<div class="form-stack">
            ${state.sessions
              .map(
                (s) => `
              <div class="card row-between" style="flex-wrap:wrap">
                <div class="col">
                  <strong>${esc(s.title || "1-on-1 Session")}</strong>
                  <span class="muted">${esc(s.tutorName)} • ${esc(s.scheduledDateLabel || "")} ${esc(s.scheduledTimeLabel || "")}</span>
                  <span class="tiny">${formatNaira(s.fee)} • Status: ${esc(s.isPaid ? "PAID" : s.paymentStatus || "PENDING")}</span>
                </div>
                <div class="row-wrap">
                  ${
                    s.isPaid
                      ? `<button type="button" class="btn btn-primary btn-sm" data-join-session="${esc(s.id)}">Join Room</button>`
                      : `<button type="button" class="btn btn-outline-mint btn-sm" data-verify-session="${esc(s.id)}">Verify Payment</button>`
                  }
                </div>
              </div>`
              )
              .join("")}
          </div>`
    }

    <div class="section-heading">
      <h3>CBT Mock History (${state.cbtResults.length})</h3>
      <button type="button" class="btn-link" id="btn-personal-cbt">Take a Test</button>
    </div>
    ${
      state.cbtResults.length === 0
        ? `<div class="empty-state"><h4>No CBT attempts yet</h4><p>Practice Biology, Mathematics, Physics, Chemistry, or English offline anytime.</p></div>`
        : `<div class="grid-2">
            ${state.cbtResults
              .slice(0, 6)
              .map(
                (r) => `
              <div class="card row-between">
                <div class="col">
                  <strong>${esc(r.subject)}</strong>
                  <span class="tiny">${esc(r.date || "")}</span>
                </div>
                <span class="pill ${Number(r.percentage) >= 70 ? "pill-mint" : "pill-yellow"}">${esc(r.score)}/${esc(r.totalQuestions)} (${esc(r.percentage)}%)</span>
              </div>`
              )
              .join("")}
          </div>`
    }
  `;
}

function renderProfileSub(user) {
  return `
    <div class="card">
      <h3 style="margin-bottom:14px">Edit Student Profile</h3>
      <form id="profile-edit-form" class="form-stack">
        <div class="field"><label for="pf-name">Full Name</label><input id="pf-name" class="input" value="${esc(user.name)}" required /></div>
        <div class="field"><label for="pf-phone">Phone Number</label><input id="pf-phone" class="input" value="${esc(user.phone || "")}" placeholder="e.g., 08012345678" /></div>
        <div class="field"><label for="pf-inst">Institution / School</label><input id="pf-inst" class="input" value="${esc(user.institution || "")}" /></div>
        <div class="grid-2">
          <div class="field"><label for="pf-faculty">Faculty</label><input id="pf-faculty" class="input" value="${esc(user.faculty || "")}" /></div>
          <div class="field"><label for="pf-dept">Department</label><input id="pf-dept" class="input" value="${esc(user.department || "")}" /></div>
        </div>
        <div class="field">
          <label for="pf-level">Academic Level</label>
          <select id="pf-level" class="select">
            ${["Undergraduate", "JAMB/UTME", "Secondary (WAEC/NECO)", "Postgraduate"]
              .map((lvl) => `<option value="${esc(lvl)}" ${user.academicLevel === lvl ? "selected" : ""}>${esc(lvl)}</option>`)
              .join("")}
          </select>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Save Profile</button>
      </form>
    </div>
  `;
}

function renderSupportSub(state) {
  return `
    <div class="card">
      <h3 style="margin-bottom:12px">Submit a Support Request or Complaint</h3>
      <form id="support-form" class="form-stack">
        <div class="field">
          <label for="sup-cat">Category</label>
          <select id="sup-cat" class="select">
            <option>Payment / Paystack</option>
            <option>Live Class / Video</option>
            <option>Tutor Conduct</option>
            <option>Account / Technical</option>
            <option>Other</option>
          </select>
        </div>
        <div class="field"><label for="sup-sub">Subject</label><input id="sup-sub" class="input" required placeholder="Brief summary..." /></div>
        <div class="field"><label for="sup-desc">Details</label><textarea id="sup-desc" class="textarea" required placeholder="Share any details so our team can resolve this quickly."></textarea></div>
        <button type="submit" class="btn btn-primary btn-block">Send Request</button>
      </form>
    </div>
    ${
      state.complaints.length > 0
        ? `<div class="section-heading"><h3>Your Submitted Tickets</h3></div>
           <div class="form-stack">
             ${state.complaints
               .map(
                 (c) => `
               <div class="card">
                 <div class="row-between"><strong>${esc(c.subject)}</strong><span class="pill pill-lavender">${esc(c.status || "OPEN")}</span></div>
                 <p class="muted" style="margin-top:4px">${esc(c.description)}</p>
                 <span class="tiny">${esc(c.category)} • ${formatRelativeTime(c.timestamp)}</span>
               </div>`
               )
               .join("")}
           </div>`
        : ""
    }
  `;
}
