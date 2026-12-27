import { verifyFirebaseBearerToken } from "../_lib/firebaseAuth.js";
import {
  callPaystack,
  readJsonBody,
  validateAmountKobo,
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
    const expectedAmountKobo = validateAmountKobo(body.expectedAmountKobo);

    const paystackResp = await callPaystack(
      `/transaction/verify/${encodeURIComponent(reference)}`,
      { method: "GET" }
    );

    const data = paystackResp.data;
    if (
      !paystackResp.status ||
      !data ||
      String(data.status).toLowerCase() !== "success" ||
      String(data.currency).toUpperCase() !== "NGN" ||
      Number(data.amount) < expectedAmountKobo ||
      (data.reference && data.reference !== reference)
    ) {
      const reason = data?.gateway_response || data?.status || paystackResp.message || "Pending";
      return res.status(400).json({
        status: false,
        message: `Paystack verification incomplete: ${reason}`
      });
    }

    if (data.metadata?.uid && String(data.metadata.uid) !== user.uid) {
      return res.status(403).json({
        status: false,
        message: "Payment reference does not belong to the signed-in account."
      });
    }

    return res.status(200).json({
      status: true,
      message: "Payment verified",
      data: {
        id: Number(data.id || 0),
        status: String(data.status || ""),
        reference: String(data.reference || reference),
        amount: Number(data.amount || 0),
        currency: String(data.currency || "NGN"),
        gateway_response: data.gateway_response || null
      }
    });
  } catch (err) {
    const statusCode = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
    return res.status(statusCode).json({
      status: false,
      message: err?.message || "Failed to verify payment."
    });
  }
}
