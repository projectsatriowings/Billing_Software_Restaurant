import { NextResponse } from "next/server";
import { handleRazorpayWebhook } from "@/server/razorpay";

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature") ?? "";
    const result = await handleRazorpayWebhook(rawBody, signature);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Webhook error";
    const status = msg.includes("signature") ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
