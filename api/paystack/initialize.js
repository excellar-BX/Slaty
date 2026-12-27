import { verifyFirebaseBearerToken } from "../_lib/firebaseAuth.js";
import {
  PAYSTACK_CALLBACK_URL,
  callPaystack,
  readJsonBody,
  sanitizeMetadata,
  validateAmountKobo,
  validateEmail,
  validateReference
} from "../_lib/paystackClient.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ status: false, message: "Method not allowed." });
  }

  try {
    const user = await verifyFirebaseBearerToken(req.headers.authorization);
    const body = await readJsonBody(req);

    const reference = validateReference(body.reference);
    const amountKobo = validateAmountKobo(body.amountKobo);
    const email = validateEmail(body.email, user.email);
    const metadata = sanitizeMetadata(body.metadata, user.uid);

    const paystackResp = await callPaystack("/transaction/initialize", {
      method: "POST",
      body: {
        email,
        amount: amountKobo,
        reference,
        callback_url: PAYSTACK_CALLBACK_URL,
        currency: "NGN",
        metadata
      }
    });

    if (!paystackResp.status || !paystackResp.data?.authorization_url) {
      return res.status(400).json({
        status: false,
        message: paystackResp.message || "Unable to initialize Paystack checkout."
      });
    }

    return res.status(200).json({
      status: true,
      message: paystackResp.message || "Authorization URL created",
      data: {
        authorization_url: paystackResp.data.authorization_url,
        access_code: paystackResp.data.access_code || "",
        reference: paystackResp.data.reference || reference
      }
    });
  } catch (err) {
    const statusCode = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
    return res.status(statusCode).json({
      status: false,
      message: err?.message || "Failed to initialize payment."
    });
  }
}
