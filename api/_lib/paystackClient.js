const PAYSTACK_BASE_URL = "https://api.paystack.co";
export const PAYSTACK_CALLBACK_URL = "https://slaty.app/paystack/callback";

const REFERENCE_REGEX = /^[A-Za-z0-9_-]{6,80}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getPaystackSecretKey() {
  const key = (process.env.PAYSTACK_SECRET_KEY || "").trim();
  if (!key) {
    const err = new Error(
      "Server Paystack key is not configured. Set PAYSTACK_SECRET_KEY in Vercel Environment Variables."
    );
    err.statusCode = 500;
    throw err;
  }
  return key;
}

export function validateReference(reference) {
  if (typeof reference !== "string" || !REFERENCE_REGEX.test(reference.trim())) {
    const err = new Error("Invalid Paystack transaction reference.");
    err.statusCode = 400;
    throw err;
  }
  return reference.trim();
}

export function validateAmountKobo(amountKobo) {
  const parsed = Number(amountKobo);
  if (!Number.isInteger(parsed) || parsed < 100 || parsed > 50_000_000) {
    const err = new Error("Transaction amount must be between 100 and 50,000,000 kobo.");
    err.statusCode = 400;
    throw err;
  }
  return parsed;
}

export function validateEmail(email, fallbackEmail = "student@slaty.edu.ng") {
  const candidate = typeof email === "string" ? email.trim() : "";
  if (candidate && EMAIL_REGEX.test(candidate) && candidate.length <= 254) {
    return candidate;
  }
  if (fallbackEmail && EMAIL_REGEX.test(fallbackEmail)) {
    return fallbackEmail;
  }
  return "student@slaty.edu.ng";
}

export function sanitizeMetadata(rawMetadata, uid) {
  const clean = {
    uid,
    tutorSplitPercent: 80,
    platformFeePercent: 20
  };
  if (rawMetadata && typeof rawMetadata === "object" && !Array.isArray(rawMetadata)) {
    const allowedKeys = ["sessionId", "tutorId", "studentId", "title"];
    for (const key of allowedKeys) {
      const val = rawMetadata[key];
      if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
        clean[key] = String(val).slice(0, 200);
      }
    }
  }
  return clean;
}

export async function callPaystack(path, { method = "GET", body } = {}) {
  const secretKey = getPaystackSecretKey();
  const response = await fetch(`${PAYSTACK_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    const message = payload?.message || `Paystack request failed (HTTP ${response.status}).`;
    const err = new Error(message);
    err.statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
    throw err;
  }
  return payload;
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  if (typeof req.body === "string") {
    return JSON.parse(req.body);
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}
