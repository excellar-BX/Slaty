import crypto from "node:crypto";

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";

let cachedAccessToken = null;
let cachedTokenExpiresAt = 0;

function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function cleanText(value, fallback, maxLen = 140) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

export function sanitizeTopicSegment(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "general";
  return raw.replace(/[^a-zA-Z0-9\-_.~%]/g, "_").slice(0, 120);
}

export function communityTopic(communityId) {
  return `community_${sanitizeTopicSegment(communityId)}`;
}

export function loadServiceAccount() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed.client_email || !parsed.private_key) {
      return null;
    }
    return {
      clientEmail: parsed.client_email,
      privateKey: String(parsed.private_key).replace(/\\n/g, "\n"),
      projectId: parsed.project_id || (process.env.FIREBASE_PROJECT_ID || "slaty-b383b").trim()
    };
  } catch {
    throw new Error("Invalid FIREBASE_SERVICE_ACCOUNT_JSON format.");
  }
}

export async function getGoogleFcmAccessToken(serviceAccount) {
  const now = Date.now();
  if (cachedAccessToken && now < cachedTokenExpiresAt) {
    return cachedAccessToken;
  }

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const header = toBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = toBase64Url(
    JSON.stringify({
      iss: serviceAccount.clientEmail,
      scope: FCM_SCOPE,
      aud: OAUTH_TOKEN_URL,
      iat,
      exp
    })
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signature = crypto
    .createSign("RSA-SHA256")
    .update(unsignedJwt)
    .end()
    .sign(serviceAccount.privateKey);
  const assertion = `${unsignedJwt}.${toBase64Url(signature)}`;

  const formBody = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion
  });

  const resp = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formBody.toString()
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.error || "Failed to obtain Google FCM OAuth token.");
  }

  const expiresInSec = Number(data.expires_in) || 3600;
  cachedAccessToken = data.access_token;
  cachedTokenExpiresAt = now + Math.max(60, expiresInSec - 120) * 1000;
  return cachedAccessToken;
}

export async function sendFcmTopicMessage(serviceAccount, message) {
  const accessToken = await getGoogleFcmAccessToken(serviceAccount);
  const fcmUrl = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(serviceAccount.projectId)}/messages:send`;
  const fcmResp = await fetch(fcmUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ message })
  });

  const fcmPayload = await fcmResp.json().catch(() => null);
  if (!fcmResp.ok) {
    const err = new Error(fcmPayload?.error?.message || `FCM send failed (HTTP ${fcmResp.status}).`);
    err.statusCode = 502;
    throw err;
  }

  return fcmPayload?.name || "";
}
