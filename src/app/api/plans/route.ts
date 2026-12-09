import { NextResponse } from "next/server";
import { listPlans } from "@/server/master";

export async function GET() {
  try {
    const plans = await listPlans();
    return NextResponse.json({ plans });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load plans" }, { status: 500 });
  }
}
