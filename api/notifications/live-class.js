import { verifyFirebaseBearerToken } from "../_lib/firebaseAuth.js";
import { readJsonBody } from "../_lib/paystackClient.js";
import { cleanText, loadServiceAccount, sendFcmTopicMessage } from "../_lib/fcmClient.js";

const LIVE_CLASSES_TOPIC = "live_classes";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ status: false, message: "Method not allowed." });
  }

  try {
    const user = await verifyFirebaseBearerToken(req.headers.authorization);
    const body = await readJsonBody(req);

    const classId = cleanText(body.classId, "", 120);
    const title = cleanText(body.title, "New Upcoming Live Class", 140);
    const tutorName = cleanText(body.tutorName, "Slaty Tutor", 100);
    const tutorId = cleanText(body.tutorId, user.uid, 128);
    const subject = cleanText(body.subject, "General", 80);
    const scheduledTime = cleanText(body.scheduledTime, "Upcoming", 80);
    const roomCode = cleanText(body.roomCode, "", 120);
    const isLive = Boolean(body.isLive);
    const fee = Number(body.fee || 0);

    if (!classId) {
      return res.status(400).json({ status: false, message: "classId is required." });
    }

    const serviceAccount = loadServiceAccount();
    if (!serviceAccount) {
      return res.status(200).json({
        status: true,
        sent: false,
        message: "FCM topic broadcast skipped: FIREBASE_SERVICE_ACCOUNT_JSON is not configured."
      });
    }

    const notifTitle = isLive ? `Live Class Now: ${title}` : `New Upcoming Class: ${title}`;
    const notifBody = isLive
      ? `${tutorName} just started ${subject} live. Tap to join now.`
      : `${tutorName} scheduled ${subject} (${scheduledTime}). Tap to view upcoming classes.`;

    const messageId = await sendFcmTopicMessage(serviceAccount, {
      topic: LIVE_CLASSES_TOPIC,
      notification: {
        title: notifTitle,
        body: notifBody
      },
      data: {
        type: "live",
        classId,
        title: notifTitle,
        classTitle: title,
        body: notifBody,
        tutorId,
        tutorName,
        subject,
        scheduledTime,
        roomCode,
        isLive: String(isLive),
        fee: String(Number.isFinite(fee) ? fee : 0),
        studentsOnly: "true"
      },
      android: {
        priority: "HIGH",
        notification: {
          channel_id: "slaty_live_classes_channel"
        }
      }
    });

    return res.status(200).json({
      status: true,
      sent: true,
      messageId
    });
  } catch (err) {
    const statusCode = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
    return res.status(statusCode).json({
      status: false,
      message: err?.message || "Failed to send live class push notification."
    });
  }
}
