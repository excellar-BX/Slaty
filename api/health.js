export default function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, message: "Method not allowed." });
  }

  return res.status(200).json({
    ok: true,
    service: "slaty-paystack-backend",
    paystackConfigured: Boolean((process.env.PAYSTACK_SECRET_KEY || "").trim())
  });
}
