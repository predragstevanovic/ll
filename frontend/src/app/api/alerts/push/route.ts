import { NextResponse } from "next/server";
import { pushPending } from "@/lib/server/push";
import { configured, limited } from "@/lib/server/verify";

/** After an analyst adds a recall: push the alerts it created right away (only alerts not pushed yet). */
export async function POST(req: Request) {
  if (limited(req, "push", 20)) return NextResponse.json({ code: "RATE_LIMITED" }, { status: 429 });
  if (!configured()) return NextResponse.json({ sent: 0 });
  return NextResponse.json(await pushPending());
}
