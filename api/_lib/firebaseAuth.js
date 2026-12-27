import crypto from "node:crypto";

const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

let cachedKeys = null;
let cacheExpiresAt = 0;

function base64UrlToBuffer(segment) {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, "base64");
}

function parseJsonSegment(segment) {
  return JSON.parse(base64UrlToBuffer(segment).toString("utf8"));
}

async function getGooglePublicKeys() {
  const now = Date.now();
  if (cachedKeys && now < cacheExpiresAt) {
    return cachedKeys;
  }

  const response = await fetch(JWKS_URL, { method: "GET" });
  if (!response.ok) {
    throw new Error(`Unable to fetch Firebase public keys (HTTP ${response.status}).`);
  }

  const cacheControl = response.headers.get("cache-control") || "";
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  const body = await response.json();
  const keysByKid = new Map();
  for (const jwk of body.keys || []) {
    if (jwk.kid) {
      keysByKid.set(jwk.kid, jwk);
    }
  }

  cachedKeys = keysByKid;
  cacheExpiresAt = now + Math.max(60, maxAgeSeconds) * 1000;
  return cachedKeys;
}

/**
 * Verifies a Firebase Auth ID token sent by the Android client using RS256 and Google's JWKs.
 */
export async function verifyFirebaseBearerToken(authHeader) {
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    const err = new Error("Missing Bearer authentication token.");
    err.statusCode = 401;
    throw err;
  }

  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) {
    const err = new Error("Malformed authentication token.");
    err.statusCode = 401;
    throw err;
  }

  let header;
  let payload;
  try {
    header = parseJsonSegment(parts[0]);
    payload = parseJsonSegment(parts[1]);
  } catch {
    const err = new Error("Invalid authentication token encoding.");
    err.statusCode = 401;
    throw err;
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    const err = new Error("Unsupported authentication token algorithm.");
    err.statusCode = 401;
    throw err;
  }

  let keys = await getGooglePublicKeys();
  let jwk = keys.get(header.kid);
  if (!jwk) {
    // Force refresh once in case Google rotated signing keys
    cacheExpiresAt = 0;
    keys = await getGooglePublicKeys();
    jwk = keys.get(header.kid);
  }
  if (!jwk) {
    const err = new Error("Unrecognized authentication signing key.");
    err.statusCode = 401;
    throw err;
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, "utf8");
  const signature = base64UrlToBuffer(parts[2]);

  const isSignatureValid = crypto.verify("RSA-SHA256", signingInput, publicKey, signature);
  if (!isSignatureValid) {
    const err = new Error("Authentication token signature verification failed.");
    err.statusCode = 401;
    throw err;
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || "slaty-b383b").trim();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    const err = new Error("Authentication token project mismatch.");
    err.statusCode = 401;
    throw err;
  }

  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    const err = new Error("Authentication token subject is invalid.");
    err.statusCode = 401;
    throw err;
  }

  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
    const err = new Error("Authentication token has expired.");
    err.statusCode = 401;
    throw err;
  }

  if (typeof payload.iat !== "number" || payload.iat > nowSeconds + 60) {
    const err = new Error("Authentication token issue time is invalid.");
    err.statusCode = 401;
    throw err;
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : ""
  };
}
