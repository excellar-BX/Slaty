import {
  db,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  collection,
  query,
  orderBy,
  onSnapshot,
  increment,
  callBackendApi
} from "./firebase.js";
import { esc, formatTime, initials, ICONS, openModal, showToast } from "./ui.js";

let activeChatUnsub = null;

export function detachActiveChatListener() {
  if (activeChatUnsub) {
    try { activeChatUnsub(); } catch {}
    activeChatUnsub = null;
  }
}

export function renderConnectView(container, state, ctx) {
  // Active community chat screen
  if (state.activeCommunityId) {
    const comm = state.communities.find((c) => c.id === state.activeCommunityId) || {
      id: state.activeCommunityId,
      name: state.activeCommunityName || "Study Community",
      memberCount: 1,
      category: "General"
    };
    renderChatScreen(container, {
      title: comm.name,
      subtitle: `${Number(comm.memberCount || 1)} members • ${comm.category || "General"}`,
      isCommunity: true,
      targetId: comm.id,
      user: state.user,
      onBack: () => {
        detachActiveChatListener();
        state.activeCommunityId = null;
        ctx.render();
      },
      onSend: async (text) => {
        const msgId = `msg_${Date.now()}`;
        const timestamp = Date.now();
        await setDoc(doc(db, "communities", comm.id, "messages", msgId), {
          id: msgId,
          senderId: state.user.id,
          senderName: state.user.name,
          senderRole: "STUDENT",
          text,
          message: text,
          timestamp,
          createdAt: timestamp
        });
        await setDoc(
          doc(db, "communities", comm.id),
          {
            lastMessage: text,
            lastMessageId: msgId,
            lastMessageTime: timestamp,
            lastSenderId: state.user.id,
            lastSenderName: state.user.name,
            updatedAt: timestamp
          },
          { merge: true }
        ).catch(() => {});

        // Broadcast closed-app FCM push notification to joined Android/mobile members
        callBackendApi("/api/notifications/community-message", {
          communityId: comm.id,
          communityName: comm.name,
          messageId: msgId,
          senderId: state.user.id,
          senderName: state.user.name,
          messageText: text,
          timestamp
        }).catch(() => {});
      }
    });
    return;
  }

  // Active 1-on-1 private chat screen
  if (state.activePrivateChatId) {
    const chat = state.privateChats.find((c) => c.id === state.activePrivateChatId);
    if (!chat) {
      state.activePrivateChatId = null;
    } else {
      renderChatScreen(container, {
        title: chat.otherUserName || "Tutor",
        subtitle: "1-on-1 Paid Tutoring Chat",
        isCommunity: false,
        targetId: chat.id,
        user: state.user,
        onBack: () => {
          detachActiveChatListener();
          state.activePrivateChatId = null;
          ctx.render();
        },
        onSend: async (text) => {
          const msgId = `pm_${Date.now()}`;
          const timestamp = Date.now();
          await setDoc(doc(db, "privateChats", chat.id, "messages", msgId), {
            id: msgId,
            senderId: state.user.id,
            senderName: state.user.name,
            senderRole: "STUDENT",
            text,
            timestamp
          });
          await setDoc(
            doc(db, "privateChats", chat.id),
            {
              lastMessage: text,
              lastMessageTime: timestamp,
              updatedAt: timestamp
            },
            { merge: true }
          ).catch(() => {});
        }
      });
      return;
    }
  }

  detachActiveChatListener();
  const sub = state.connectSubTab || "communities";

  container.innerHTML = `
    <div class="row-between">
      <div>
        <h2 style="font-size:21px">Connect & Study Hub</h2>
        <p class="muted">Join study communities and message your booked tutors in real time.</p>
      </div>
      ${sub === "communities" ? `<button type="button" class="btn btn-primary btn-sm" id="btn-create-comm">+ New Group</button>` : ""}
    </div>

    <div class="subtabs">
      <button type="button" class="subtab ${sub === "communities" ? "active" : ""}" data-connect-tab="communities">Study Communities (${state.communities.length})</button>
      <button type="button" class="subtab ${sub === "private" ? "active" : ""}" data-connect-tab="private">Private Chats (${state.privateChats.length})</button>
    </div>

    ${
      sub === "communities"
        ? `<div class="grid-2">
            ${state.communities
              .map((c) => {
                const joined = state.joinedCommunityIds.has(c.id);
                const isCreator = c.createdById && c.createdById === state.user.id;
                return `
                <div class="card ${joined ? "card-mint" : ""}" style="display:flex;flex-direction:column;gap:10px">
                  <div class="row-between">
                    <div class="row" style="min-width:0">
                      <div class="avatar avatar-sm">${esc(initials(c.name))}</div>
                      <div class="col">
                        <strong style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</strong>
                        <span class="tiny">${Number(c.memberCount || 1)} members • ${esc(c.category || "General")}</span>
                      </div>
                    </div>
                    ${joined ? `<span class="pill pill-mint">Joined</span>` : ""}
                  </div>
                  <p class="muted">${esc(c.description || "Academic peer study group.")}</p>
                  ${c.lastMessage ? `<p class="tiny" style="color:#cfd2e6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.lastSenderName || "Member")}: ${esc(c.lastMessage)}</p>` : ""}
                  <div class="row-wrap" style="justify-content:space-between">
                    <div class="row-wrap">
                      <button type="button" class="btn btn-primary btn-sm" data-open-group="${esc(c.id)}">${joined ? "Open Chat" : "Join & Chat"}</button>
                      ${joined ? `<button type="button" class="btn btn-secondary btn-sm" data-leave-group="${esc(c.id)}">Leave</button>` : ""}
                    </div>
                    ${isCreator ? `<button type="button" class="btn btn-danger btn-sm" data-delete-group="${esc(c.id)}">Delete</button>` : ""}
                  </div>
                </div>`;
              })
              .join("")}
          </div>`
        : state.privateChats.length === 0
        ? `<div class="empty-state">
            <h4>No private tutor chats yet</h4>
            <p>Book a 1-on-1 session with a verified tutor to unlock direct messaging here.</p>
            <button type="button" class="btn btn-outline-mint btn-sm" id="btn-go-find-tutor">Find a Tutor</button>
          </div>`
        : `<div class="form-stack">
            ${state.privateChats
              .map(
                (chat) => `
              <button type="button" class="card row" style="text-align:left;width:100%" data-open-pm="${esc(chat.id)}">
                <div class="avatar">${esc(initials(chat.otherUserName))}</div>
                <div class="col flex-1">
                  <div class="row-between">
                    <strong>${esc(chat.otherUserName)}</strong>
                    <span class="tiny">${esc(chat.lastMessageTime || "")}</span>
                  </div>
                  <span class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(chat.lastMessage || "Tap to open chat")}</span>
                </div>
              </button>`
              )
              .join("")}
          </div>`
    }
  `;

  container.querySelectorAll("[data-connect-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.connectSubTab = btn.dataset.connectTab;
      ctx.render();
    });
  });

  container.querySelector("#btn-go-find-tutor")?.addEventListener("click", () => ctx.setTab("tutors"));

  container.querySelector("#btn-create-comm")?.addEventListener("click", () => {
    openModal(
      "Create Study Community",
      `
      <form id="create-comm-form" class="form-stack">
        <div class="field">
          <label for="cc-name">Community Name</label>
          <input id="cc-name" class="input" required placeholder="e.g., Organic Chemistry Circle" />
        </div>
        <div class="field">
          <label for="cc-cat">Category / Subject</label>
          <select id="cc-cat" class="select">
            <option>General</option>
            <option>Mathematics</option>
            <option>Physics</option>
            <option>Chemistry</option>
            <option>Biology</option>
            <option>Engineering</option>
            <option>Exam Prep</option>
          </select>
        </div>
        <div class="field">
          <label for="cc-desc">Description</label>
          <textarea id="cc-desc" class="textarea" required placeholder="What will members study and share here?"></textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Create Community</button>
      </form>
      `,
      (modalBody, close) => {
        modalBody.querySelector("#create-comm-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          const name = modalBody.querySelector("#cc-name").value.trim();
          const category = modalBody.querySelector("#cc-cat").value;
          const description = modalBody.querySelector("#cc-desc").value.trim();
          if (!name) return;
          const id = `comm_${Date.now()}`;
          await setDoc(doc(db, "communities", id), {
            id,
            name,
            description,
            category,
            memberCount: 1,
            unreadCount: 0,
            subjects: [category],
            academicLevels: ["Undergraduate", "JAMB/UTME"],
            createdById: state.user.id,
            createdByName: state.user.name,
            createdAt: Date.now()
          });
          ctx.joinCommunity(id);
          close();
          showToast(`Created "${name}"`);
        });
      }
    );
  });

  container.querySelectorAll("[data-open-group]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.openCommunityChat(btn.dataset.openGroup, true));
  });

  container.querySelectorAll("[data-leave-group]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.leaveGroup;
      ctx.leaveCommunity(id);
      await setDoc(doc(db, "communities", id), { memberCount: increment(-1) }, { merge: true }).catch(() => {});
      showToast("Left community — notifications stopped for this group");
    });
  });

  container.querySelectorAll("[data-delete-group]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.deleteGroup;
      if (!window.confirm("Delete this community and all its messages?")) return;
      try {
        const msgs = await getDocs(collection(db, "communities", id, "messages"));
        await Promise.all(msgs.docs.map((d) => deleteDoc(d.ref)));
        await deleteDoc(doc(db, "communities", id));
        ctx.leaveCommunity(id);
        showToast("Community deleted");
      } catch (err) {
        showToast(err.message || "Could not delete community.", true);
      }
    });
  });

  container.querySelectorAll("[data-open-pm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activePrivateChatId = btn.dataset.openPm;
      ctx.render();
    });
  });
}

function renderChatScreen(container, { title, subtitle, isCommunity, targetId, user, onBack, onSend }) {
  detachActiveChatListener();
  container.innerHTML = `
    <div class="chat-panel">
      <div class="chat-header">
        <button type="button" class="icon-btn" id="chat-back-btn" aria-label="Back">${ICONS.back}</button>
        <div class="avatar avatar-sm">${esc(initials(title))}</div>
        <div class="col flex-1">
          <strong style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</strong>
          <span class="tiny">${esc(subtitle)}</span>
        </div>
      </div>
      <div class="chat-messages" id="chat-messages-scroll">
        <div class="empty-state" style="background:transparent;border:none"><div class="spinner"></div></div>
      </div>
      <form class="chat-composer" id="chat-send-form">
        <input id="chat-msg-input" placeholder="Write a message..." autocomplete="off" />
        <button type="submit" class="icon-btn" style="background:var(--mint);color:#081713" aria-label="Send message">${ICONS.send}</button>
      </form>
    </div>
  `;

  container.querySelector("#chat-back-btn")?.addEventListener("click", onBack);
  const scrollEl = container.querySelector("#chat-messages-scroll");

  const colPath = isCommunity
    ? collection(db, "communities", targetId, "messages")
    : collection(db, "privateChats", targetId, "messages");

  activeChatUnsub = onSnapshot(query(colPath, orderBy("timestamp", "asc")), (snap) => {
    if (snap.empty) {
      scrollEl.innerHTML = `<div class="empty-state" style="background:transparent;border:none"><h4>Start the conversation!</h4><p>Messages sync live with everyone on Android and Web.</p></div>`;
      return;
    }
    scrollEl.innerHTML = snap.docs
      .map((d) => {
        const m = d.data();
        const isMe = m.senderId === user.id;
        return `
          <div class="msg-bubble ${isMe ? "me" : ""}">
            ${!isMe && isCommunity ? `<span class="msg-sender">${esc(m.senderName || "Member")}</span>` : ""}
            <span class="msg-text">${esc(m.text || m.message || "")}</span>
            <span class="msg-time">${formatTime(m.timestamp || m.createdAt)}</span>
          </div>`;
      })
      .join("");
    scrollEl.scrollTop = scrollEl.scrollHeight;
  });

  container.querySelector("#chat-send-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = container.querySelector("#chat-msg-input");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    try {
      await onSend(text);
    } catch (err) {
      showToast(err.message || "Failed to send message.", true);
    }
  });
}
