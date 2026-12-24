import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { logEvent } from "@/server/master";

export async function POST(req: Request) {
  const secret = process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Webhook secret not configured" }, { status: 500 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!rawBody || !signature) {
    return NextResponse.json({ error: "Missing body or signature" }, { status: 400 });
  }

  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const event = JSON.parse(rawBody);
    const eventType = String(event?.event ?? "unknown");
    await logEvent("webhook", `Razorpay webhook: ${eventType}`, null).catch(() => {});
    return NextResponse.json({ status: "ok", event: eventType });
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
}
