import {
  db,
  collection,
  doc,
  addDoc,
  query,
  orderBy,
  onSnapshot
} from "./firebase.js";
import { WebRtcRoomClient } from "./webrtc.js";
import { esc, formatNaira, formatTime, initials, ICONS, normalizeRoomCode, showToast } from "./ui.js";

let activeRoomCleanup = null;

export function renderLiveClassesView(container, state, ctx) {
  const filter = state.liveFilter || "all";
  const q = (state.liveSearch || "").trim().toLowerCase();

  const classes = state.liveClasses.filter((lc) => {
    const matchFilter = filter === "all" || (filter === "live" ? lc.isLive : !lc.isLive);
    const matchQ =
      !q ||
      String(lc.title || "").toLowerCase().includes(q) ||
      String(lc.tutorName || "").toLowerCase().includes(q) ||
      String(lc.subject || "").toLowerCase().includes(q);
    return matchFilter && matchQ;
  });

  container.innerHTML = `
    <div class="row-between">
      <div>
        <h2 style="font-size:21px">Live Video Classes</h2>
        <p class="muted">Real-time sync with tutors. Join from your browser with two-way audio & video.</p>
      </div>
      <span class="pill pill-mint">${state.liveClasses.length} active</span>
    </div>

    <div class="search-bar">
      ${ICONS.tutors}
      <input id="live-search-input" type="search" placeholder="Search class title, subject, or tutor..." value="${esc(state.liveSearch || "")}" />
    </div>

    <div class="subtabs subtabs-3">
      <button type="button" class="subtab ${filter === "all" ? "active" : ""}" data-live-filter="all">All Classes</button>
      <button type="button" class="subtab ${filter === "live" ? "active" : ""}" data-live-filter="live">Live Now</button>
      <button type="button" class="subtab ${filter === "upcoming" ? "active" : ""}" data-live-filter="upcoming">Scheduled</button>
    </div>

    ${
      classes.length === 0
        ? `<div class="empty-state">
            <h4>No classes in this view</h4>
            <p>When a tutor schedules or starts a live class in the Slaty app, it shows up here immediately — and removed classes disappear right away.</p>
          </div>`
        : `<div class="grid-2">
            ${classes
              .map(
                (lc) => `
              <div class="card ${lc.isLive ? "card-mint" : ""}" style="display:flex;flex-direction:column;gap:12px">
                <div class="row-between">
                  <span class="pill ${lc.isLive ? "pill-live" : "pill-lavender"}">
                    ${lc.isLive ? `<span class="pulse-dot"></span> LIVE NOW` : "Scheduled"}
                  </span>
                  <span class="pill pill-mint">${formatNaira(lc.fee)}</span>
                </div>
                <div class="col">
                  <strong style="font-size:16px">${esc(lc.title)}</strong>
                  <span class="muted">${esc(lc.tutorName)} • ${esc(lc.subject || "General")}</span>
                  <span class="tiny">${esc(lc.scheduledTime || "Upcoming")} • ${Number(lc.durationMinutes || 60)} mins</span>
                </div>
                <button type="button" class="btn ${lc.isLive ? "btn-primary" : "btn-outline-mint"} btn-block" data-join-live="${esc(lc.id)}">
                  ${ICONS.live} ${lc.isLive ? "Join Live Classroom" : "Enter Class Room"}
                </button>
              </div>`
              )
              .join("")}
          </div>`
    }
  `;

  const searchInput = container.querySelector("#live-search-input");
  searchInput?.addEventListener("input", () => {
    state.liveSearch = searchInput.value;
    ctx.render();
    const next = document.querySelector("#live-search-input");
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll("[data-live-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.liveFilter = btn.dataset.liveFilter;
      ctx.render();
    });
  });

  container.querySelectorAll("[data-join-live]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lc = state.liveClasses.find((c) => c.id === btn.dataset.joinLive);
      if (lc) ctx.joinLiveClass(lc);
    });
  });
}

export async function openLiveRoomOverlay(session, user, onClosed) {
  if (activeRoomCleanup) {
    await activeRoomCleanup();
  }

  const roomCode = normalizeRoomCode(session.roomCode || session.title);
  const overlay = document.createElement("div");
  overlay.className = "room-overlay";
  overlay.innerHTML = `
    <div class="room-topbar">
      <div class="col" style="min-width:0">
        <strong style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(session.title)}</strong>
        <span class="tiny" id="room-status-text">Connecting to ${esc(roomCode)}...</span>
      </div>
      <span class="pill pill-live"><span class="pulse-dot"></span> LIVE</span>
    </div>
    <div class="room-body">
      <div class="room-stage" id="room-video-stage"></div>
      <div class="room-side-panel" id="room-chat-panel" style="display:none">
        <div class="chat-header">
          <strong class="flex-1" style="font-size:14px">In-Class Chat & Q&A</strong>
          <button type="button" class="icon-btn" id="room-chat-close" style="width:36px;height:36px">${ICONS.close}</button>
        </div>
        <div class="chat-messages" id="room-chat-messages"></div>
        <form class="chat-composer" id="room-chat-form">
          <input id="room-chat-input" placeholder="Ask a question..." autocomplete="off" />
          <button type="submit" class="icon-btn" style="background:var(--mint);color:#081713">${ICONS.send}</button>
        </form>
      </div>
    </div>
    <div class="room-controls">
      <button type="button" class="ctrl-btn" id="ctrl-mic">${ICONS.mic}<span>Mic</span></button>
      <button type="button" class="ctrl-btn" id="ctrl-cam">${ICONS.cam}<span>Cam</span></button>
      <button type="button" class="ctrl-btn" id="ctrl-hand">${ICONS.hand}<span>Hand</span></button>
      <button type="button" class="ctrl-btn" id="ctrl-chat">${ICONS.connect}<span>Chat</span></button>
      <button type="button" class="ctrl-btn leave" id="ctrl-leave">Leave</button>
    </div>
  `;
  document.body.appendChild(overlay);

  const stage = overlay.querySelector("#room-video-stage");
  const statusEl = overlay.querySelector("#room-status-text");
  const chatPanel = overlay.querySelector("#room-chat-panel");
  const chatMsgsEl = overlay.querySelector("#room-chat-messages");
  const micBtn = overlay.querySelector("#ctrl-mic");
  const camBtn = overlay.querySelector("#ctrl-cam");
  const handBtn = overlay.querySelector("#ctrl-hand");

  let participants = [];
  let policy = { allowStudentMic: true, allowStudentCamera: true, allowStudentChat: true };
  let localStream = null;
  let remoteStreams = new Map();
  let micWanted = true;
  let camWanted = true;
  let handRaised = false;
  let closed = false;

  const isMicLocked = () => {
    const me = participants.find((p) => p.userId === user.id);
    if (!me) return !policy.allowStudentMic;
    return Boolean(me.forceMutedByTutor || (!policy.allowStudentMic && !me.canSpeakWhenLocked));
  };

  const renderTiles = () => {
    stage.innerHTML = "";

    // Local student tile
    const localTile = document.createElement("div");
    localTile.className = "video-tile speaking";
    if (localStream && localStream.getVideoTracks().some((t) => t.enabled)) {
      const v = document.createElement("video");
      v.autoplay = true;
      v.muted = true;
      v.playsInline = true;
      v.className = "mirror";
      v.srcObject = localStream;
      localTile.appendChild(v);
    } else {
      localTile.innerHTML = `<div class="video-placeholder"><div class="avatar">${esc(initials(user.name))}</div><span class="tiny">Camera Off</span></div>`;
    }
    const localLbl = document.createElement("div");
    localLbl.className = "video-label";
    localLbl.innerHTML = `<span>You (${esc(user.name)})</span><span>${micWanted && !isMicLocked() ? "Mic On" : "Muted"}</span>`;
    localTile.appendChild(localLbl);
    stage.appendChild(localTile);

    // Remote peers
    participants
      .filter((p) => p.userId !== user.id && !p.isKicked)
      .forEach((peer) => {
        const stream = remoteStreams.get(peer.userId);
        const tile = document.createElement("div");
        tile.className = "video-tile";
        const hasVideo = stream && stream.getVideoTracks().length > 0 && peer.isCameraEnabled !== false;
        if (stream) {
          const v = document.createElement("video");
          v.autoplay = true;
          v.playsInline = true;
          v.srcObject = stream;
          if (!hasVideo) v.style.opacity = "0";
          tile.appendChild(v);
        }
        if (!hasVideo) {
          const ph = document.createElement("div");
          ph.className = "video-placeholder";
          ph.style.position = "absolute";
          ph.innerHTML = `<div class="avatar">${esc(initials(peer.name))}</div><span class="tiny">${peer.isHost ? "Tutor Host" : "Student"}</span>`;
          tile.appendChild(ph);
        }
        const lbl = document.createElement("div");
        lbl.className = "video-label";
        lbl.innerHTML = `<span>${esc(peer.name)}${peer.isHost ? " (Tutor)" : ""}${peer.isHandRaised ? " ✋" : ""}</span><span>${peer.isMicEnabled === false ? "Muted" : "Live"}</span>`;
        tile.appendChild(lbl);
        stage.appendChild(tile);
      });
  };

  const updateControlButtons = () => {
    const locked = isMicLocked();
    const effectiveMic = micWanted && !locked;
    micBtn.className = `ctrl-btn ${effectiveMic ? "active" : "off"}`;
    micBtn.innerHTML = `${effectiveMic ? ICONS.mic : ICONS.micOff}<span>${locked ? "Locked" : effectiveMic ? "Mic" : "Muted"}</span>`;
    camBtn.className = `ctrl-btn ${camWanted ? "active" : "off"}`;
    camBtn.innerHTML = `${camWanted ? ICONS.cam : ICONS.camOff}<span>${camWanted ? "Cam" : "Off"}</span>`;
    handBtn.className = `ctrl-btn ${handRaised ? "active" : ""}`;
  };

  const rtc = new WebRtcRoomClient({
    roomCode,
    user,
    onLocalStream: (stream) => {
      localStream = stream;
      renderTiles();
      updateControlButtons();
    },
    onRemoteStream: (uid, stream) => {
      remoteStreams.set(uid, stream);
      renderTiles();
    },
    onRemoteLeft: (uid) => {
      remoteStreams.delete(uid);
      renderTiles();
    },
    onStatus: (msg) => {
      showToast(msg);
      statusEl.textContent = msg;
    }
  });

  await rtc.join(true, true);
  renderTiles();
  updateControlButtons();

  const unsubPolicy = onSnapshot(doc(db, "live_rooms", roomCode), (snap) => {
    if (!snap.exists() || closed) return;
    policy = { ...policy, ...snap.data() };
    if (policy.isClassEnded) {
      showToast("The tutor has ended this live class.");
      cleanup();
      return;
    }
    if (Array.isArray(policy.kickedUserIds) && policy.kickedUserIds.includes(user.id)) {
      showToast("You were removed from this classroom.", true);
      cleanup();
      return;
    }
    const locked = isMicLocked();
    if (locked) rtc.setMicEnabled(false);
    else rtc.setMicEnabled(micWanted);
    updateControlButtons();
  });

  const unsubParticipants = onSnapshot(
    collection(db, "live_rooms", roomCode, "participants"),
    (snap) => {
      if (closed) return;
      participants = snap.docs.map((d) => ({ userId: d.id, ...d.data() }));
      statusEl.textContent = `${participants.filter((p) => !p.isKicked).length} participant(s) • Open-Mic Ready`;
      rtc.syncParticipants(participants);
      if (isMicLocked()) rtc.setMicEnabled(false);
      updateControlButtons();
      renderTiles();
    }
  );

  const unsubMessages = onSnapshot(
    query(collection(db, "live_rooms", roomCode, "messages"), orderBy("timestamp", "asc")),
    (snap) => {
      if (closed) return;
      chatMsgsEl.innerHTML = snap.docs
        .map((d) => {
          const m = d.data();
          const isMe = m.senderId === user.id;
          return `
            <div class="msg-bubble ${isMe ? "me" : ""}">
              <span class="msg-sender">${esc(m.senderName || "Participant")}${m.isQuestion ? " • Q&A" : ""}</span>
              <span class="msg-text">${esc(m.text || "")}</span>
              <span class="msg-time">${formatTime(m.timestamp)}</span>
            </div>`;
        })
        .join("");
      chatMsgsEl.scrollTop = chatMsgsEl.scrollHeight;
    }
  );

  const cleanup = async () => {
    if (closed) return;
    closed = true;
    activeRoomCleanup = null;
    try { unsubPolicy(); } catch {}
    try { unsubParticipants(); } catch {}
    try { unsubMessages(); } catch {}
    await rtc.leave();
    overlay.remove();
    onClosed?.();
  };
  activeRoomCleanup = cleanup;

  micBtn.addEventListener("click", async () => {
    if (isMicLocked()) {
      showToast("Tutor has muted student microphones. Raise your hand to speak.");
      return;
    }
    micWanted = !micWanted;
    await rtc.setMicEnabled(micWanted);
    updateControlButtons();
    renderTiles();
  });

  camBtn.addEventListener("click", async () => {
    if (!policy.allowStudentCamera) {
      showToast("Tutor has paused student cameras.");
      return;
    }
    camWanted = !camWanted;
    await rtc.setCameraEnabled(camWanted);
    updateControlButtons();
    renderTiles();
  });

  handBtn.addEventListener("click", async () => {
    handRaised = !handRaised;
    await rtc.setHandRaised(handRaised);
    updateControlButtons();
    showToast(handRaised ? "Hand raised!" : "Hand lowered");
  });

  overlay.querySelector("#ctrl-chat").addEventListener("click", () => {
    chatPanel.style.display = chatPanel.style.display === "none" ? "flex" : "none";
  });
  overlay.querySelector("#room-chat-close").addEventListener("click", () => {
    chatPanel.style.display = "none";
  });
  overlay.querySelector("#ctrl-leave").addEventListener("click", cleanup);

  overlay.querySelector("#room-chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!policy.allowStudentChat) {
      showToast("Tutor has temporarily disabled class chat.");
      return;
    }
    const input = overlay.querySelector("#room-chat-input");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    await addDoc(collection(db, "live_rooms", roomCode, "messages"), {
      senderId: user.id,
      senderName: user.name,
      senderRole: "STUDENT",
      text,
      timestamp: Date.now(),
      isQuestion: text.includes("?")
    }).catch(() => showToast("Failed to send chat message.", true));
  });
}
