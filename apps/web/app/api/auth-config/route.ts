import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const headers = { "Cache-Control": "no-store" };
  if (!url || !key?.startsWith("sb_publishable_")) {
    return NextResponse.json({ message: "Account sign-in needs a Supabase URL and publishable key." }, { status: 503, headers });
  }
  return NextResponse.json({ url, key }, { headers });
}
