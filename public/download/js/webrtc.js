import {
  db,
  doc,
  setDoc,
  deleteDoc,
  addDoc,
  collection,
  query,
  where,
  onSnapshot
} from "./firebase.js";
import { buildChannelId, normalizeRoomCode } from "./ui.js";

const ICE_SERVERS = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  {
    urls: "turn:openrelay.metered.ca:80",
    username: "openrelayproject",
    credential: "openrelayproject"
  },
  {
    urls: "turn:openrelay.metered.ca:443",
    username: "openrelayproject",
    credential: "openrelayproject"
  },
  {
    urls: "turn:openrelay.metered.ca:443?transport=tcp",
    username: "openrelayproject",
    credential: "openrelayproject"
  }
];

/**
 * Full-duplex WebRTC mesh classroom client interoperable with the Slaty Android app.
 * Uses directional peer signals (live_rooms/{roomCode}/signals/{channelId}/peers/{senderUid})
 * and Perfect Negotiation (polite = localUid > remoteUid).
 */
export class WebRtcRoomClient {
  constructor({ roomCode, user, onLocalStream, onRemoteStream, onRemoteLeft, onStatus }) {
    this.roomCode = normalizeRoomCode(roomCode);
    this.user = user;
    this.sessionToken = Date.now();
    this.onLocalStream = onLocalStream;
    this.onRemoteStream = onRemoteStream;
    this.onRemoteLeft = onRemoteLeft;
    this.onStatus = onStatus;
    this.localStream = null;
    this.peers = new Map(); // remoteUid -> session object
    this.disposed = false;
  }

  async join(startCamera = true, startMic = true) {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user"
        }
      });
      this.localStream.getAudioTracks().forEach((t) => (t.enabled = startMic));
      this.localStream.getVideoTracks().forEach((t) => (t.enabled = startCamera));
      this.onLocalStream?.(this.localStream);
    } catch {
      // Fallback: try audio-only if camera unavailable/denied
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        });
        this.localStream.getAudioTracks().forEach((t) => (t.enabled = startMic));
        this.onLocalStream?.(this.localStream);
        this.onStatus?.("Joined with microphone only (camera permission unavailable).");
      } catch {
        this.onStatus?.("Joined in view & listen-only mode (allow mic/cam to speak).");
      }
    }

    await setDoc(
      doc(db, "live_rooms", this.roomCode, "participants", this.user.id),
      {
        userId: this.user.id,
        name: this.user.name,
        role: "STUDENT",
        isHost: false,
        isHandRaised: false,
        isMicEnabled: this.isMicEnabled(),
        isCameraEnabled: this.isCameraEnabled(),
        forceMutedByTutor: false,
        forceCameraOffByTutor: false,
        canSpeakWhenLocked: false,
        isKicked: false,
        sessionToken: this.sessionToken,
        joinedAt: Date.now()
      },
      { merge: true }
    ).catch(() => {});
  }

  isMicEnabled() {
    return Boolean(this.localStream?.getAudioTracks().some((t) => t.enabled));
  }

  isCameraEnabled() {
    return Boolean(this.localStream?.getVideoTracks().some((t) => t.enabled));
  }

  async setMicEnabled(enabled) {
    if (!this.localStream) return;
    this.localStream.getAudioTracks().forEach((t) => (t.enabled = enabled));
    await setDoc(
      doc(db, "live_rooms", this.roomCode, "participants", this.user.id),
      { isMicEnabled: enabled },
      { merge: true }
    ).catch(() => {});
  }

  async setCameraEnabled(enabled) {
    if (!this.localStream) return;
    this.localStream.getVideoTracks().forEach((t) => (t.enabled = enabled));
    await setDoc(
      doc(db, "live_rooms", this.roomCode, "participants", this.user.id),
      { isCameraEnabled: enabled },
      { merge: true }
    ).catch(() => {});
  }

  async setHandRaised(raised) {
    await setDoc(
      doc(db, "live_rooms", this.roomCode, "participants", this.user.id),
      { isHandRaised: raised },
      { merge: true }
    ).catch(() => {});
  }

  syncParticipants(participants) {
    if (this.disposed) return;
    const remotes = participants.filter((p) => p.userId !== this.user.id && !p.isKicked);
    const activeIds = new Set(remotes.map((r) => r.userId));

    for (const [uid] of this.peers.entries()) {
      if (!activeIds.has(uid)) {
        this._closePeer(uid);
      }
    }

    for (const remote of remotes) {
      const existing = this.peers.get(remote.userId);
      if (!existing) {
        this._startPeer(remote);
      } else if (remote.sessionToken && remote.sessionToken !== existing.remoteSessionToken) {
        this._closePeer(remote.userId);
        this._startPeer(remote);
      }
    }
  }

  _startPeer(remote) {
    const channelId = buildChannelId(this.user.id, remote.userId);
    const isPolite = this.user.id > remote.userId;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    const session = {
      remoteUid: remote.userId,
      remoteSessionToken: remote.sessionToken || 0,
      channelId,
      isPolite,
      pc,
      makingOffer: false,
      ignoreOffer: false,
      seq: 0,
      lastSignalKey: "",
      processedIce: new Set(),
      pendingIce: [],
      remoteStream: new MediaStream(),
      unsubs: []
    };

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else {
      pc.addTransceiver("audio", { direction: "recvonly" });
      pc.addTransceiver("video", { direction: "recvonly" });
    }

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        session.remoteStream = event.streams[0];
      } else if (event.track) {
        session.remoteStream.addTrack(event.track);
      }
      this.onRemoteStream?.(remote.userId, session.remoteStream);
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.disposed) return;
      addDoc(
        collection(db, "live_rooms", this.roomCode, "signals", channelId, "ice_candidates"),
        {
          senderUid: this.user.id,
          sdpMid: event.candidate.sdpMid || "",
          sdpMLineIndex: event.candidate.sdpMLineIndex ?? 0,
          sdp: event.candidate.candidate || "",
          senderSessionToken: this.sessionToken,
          timestamp: Date.now()
        }
      ).catch(() => {});
    };

    pc.onnegotiationneeded = () => {
      this._negotiate(session);
    };

    const signalDocRef = doc(db, "live_rooms", this.roomCode, "signals", channelId, "peers", remote.userId);
    const unsubSignal = onSnapshot(signalDocRef, async (snap) => {
      if (!snap.exists() || this.disposed) return;
      const sig = snap.data();
      if (!sig || !sig.sdp || !sig.type) return;
      const sigKey = `${sig.type}|${sig.seq || 0}|${sig.senderSessionToken || 0}`;
      if (sigKey === session.lastSignalKey) return;
      session.lastSignalKey = sigKey;
      await this._handleSignal(session, sig);
    });

    const iceQuery = query(
      collection(db, "live_rooms", this.roomCode, "signals", channelId, "ice_candidates"),
      where("senderUid", "==", remote.userId)
    );
    const unsubIce = onSnapshot(iceQuery, (snap) => {
      if (this.disposed) return;
      snap.docs.forEach((d) => {
        if (session.processedIce.has(d.id)) return;
        const data = d.data();
        if (!data?.sdp) return;
        session.processedIce.add(d.id);
        const candidate = new RTCIceCandidate({
          sdpMid: data.sdpMid || undefined,
          sdpMLineIndex: Number(data.sdpMLineIndex || 0),
          candidate: data.sdp
        });
        if (pc.remoteDescription) {
          pc.addIceCandidate(candidate).catch(() => {});
        } else {
          session.pendingIce.push(candidate);
        }
      });
    });

    session.unsubs.push(unsubSignal, unsubIce);
    this.peers.set(remote.userId, session);

    if (!isPolite) {
      setTimeout(() => this._negotiate(session), 250);
    }
  }

  async _negotiate(session) {
    if (this.disposed || !this.peers.has(session.remoteUid)) return;
    const { pc } = session;
    if (session.makingOffer || pc.signalingState !== "stable") return;
    try {
      session.makingOffer = true;
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      if (pc.signalingState !== "stable" || this.disposed) return;
      await pc.setLocalDescription(offer);
      session.seq += 1;
      await setDoc(
        doc(db, "live_rooms", this.roomCode, "signals", session.channelId, "peers", this.user.id),
        {
          senderUid: this.user.id,
          type: "OFFER",
          sdp: pc.localDescription?.sdp || offer.sdp,
          seq: session.seq,
          forOfferSeq: 0,
          forOfferToken: 0,
          senderSessionToken: this.sessionToken,
          timestamp: Date.now()
        }
      );
    } catch {
      // Ignored during concurrent negotiation
    } finally {
      session.makingOffer = false;
    }
  }

  async _handleSignal(session, sig) {
    const { pc } = session;
    try {
      if (sig.type === "OFFER") {
        const collision = session.makingOffer || pc.signalingState !== "stable";
        session.ignoreOffer = !session.isPolite && collision;
        if (session.ignoreOffer) return;

        if (collision && session.isPolite) {
          await pc.setLocalDescription({ type: "rollback" }).catch(() => {});
        }
        await pc.setRemoteDescription({ type: "offer", sdp: sig.sdp });
        this._drainIce(session);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        session.seq += 1;
        await setDoc(
          doc(db, "live_rooms", this.roomCode, "signals", session.channelId, "peers", this.user.id),
          {
            senderUid: this.user.id,
            type: "ANSWER",
            sdp: pc.localDescription?.sdp || answer.sdp,
            seq: session.seq,
            forOfferSeq: Number(sig.seq || 0),
            forOfferToken: Number(sig.senderSessionToken || 0),
            senderSessionToken: this.sessionToken,
            timestamp: Date.now()
          }
        );
      } else if (sig.type === "ANSWER" && pc.signalingState === "have-local-offer") {
        await pc.setRemoteDescription({ type: "answer", sdp: sig.sdp });
        this._drainIce(session);
      }
    } catch {
      // Ignore stale signaling races
    }
  }

  _drainIce(session) {
    while (session.pendingIce.length > 0) {
      const c = session.pendingIce.shift();
      session.pc.addIceCandidate(c).catch(() => {});
    }
  }

  _closePeer(remoteUid) {
    const session = this.peers.get(remoteUid);
    if (!session) return;
    this.peers.delete(remoteUid);
    session.unsubs.forEach((u) => {
      try { u(); } catch {}
    });
    try { session.pc.close(); } catch {}
    this.onRemoteLeft?.(remoteUid);
  }

  async leave() {
    if (this.disposed) return;
    this.disposed = true;
    for (const uid of Array.from(this.peers.keys())) {
      this._closePeer(uid);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      this.localStream = null;
    }
    await deleteDoc(doc(db, "live_rooms", this.roomCode, "participants", this.user.id)).catch(() => {});
  }
}
