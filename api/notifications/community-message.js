import { verifyFirebaseBearerToken } from "../_lib/firebaseAuth.js";
import { readJsonBody } from "../_lib/paystackClient.js";
import {
  cleanText,
  communityTopic,
  loadServiceAccount,
  sendFcmTopicMessage
} from "../_lib/fcmClient.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ status: false, message: "Method not allowed." });
  }

  try {
    const user = await verifyFirebaseBearerToken(req.headers.authorization);
    const body = await readJsonBody(req);

    const communityId = cleanText(body.communityId, "", 120);
    const messageText = cleanText(body.messageText || body.text || body.body, "", 320);
    const communityName = cleanText(body.communityName, "Study Community", 100);
    const senderName = cleanText(body.senderName, "Member", 80);
    const senderId = cleanText(body.senderId, user.uid, 128);
    const messageId = cleanText(body.messageId, `msg_${Date.now()}`, 128);
    const timestamp = Number(body.timestamp) || Date.now();

    if (!communityId || !messageText) {
      return res.status(400).json({
        status: false,
        message: "communityId and messageText are required."
      });
    }

    const serviceAccount = loadServiceAccount();
    if (!serviceAccount) {
      return res.status(200).json({
        status: true,
        sent: false,
        message: "FCM topic broadcast skipped: FIREBASE_SERVICE_ACCOUNT_JSON is not configured."
      });
    }

    const topic = communityTopic(communityId);
    const notifTitle = communityName;
    const notifBody = `${senderName}: ${messageText}`;

    // Send as high-priority data-only FCM message so SlatyFirebaseMessagingService runs in
    // foreground, background, and closed state to suppress the sender's own echo, verify
    // joined membership, deduplicate by messageId, and deep-link to the exact community chat.
    const fcmMessageId = await sendFcmTopicMessage(serviceAccount, {
      topic,
      data: {
        type: "community",
        isCommunity: "true",
        communityId,
        communityName,
        messageId,
        senderId,
        senderName,
        messageText,
        title: notifTitle,
        body: notifBody,
        timestamp: String(timestamp)
      },
      android: {
        priority: "HIGH"
      }
    });

    return res.status(200).json({
      status: true,
      sent: true,
      topic,
      messageId: fcmMessageId
    });
  } catch (err) {
    const statusCode = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
    return res.status(statusCode).json({
      status: false,
      message: err?.message || "Failed to send community message push notification."
    });
  }
}
