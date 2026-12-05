import { NextRequest, NextResponse } from "next/server";
import { verifyAdminSession } from "@/lib/session";
import { fetchAllRows, supabaseAdmin } from "@/lib/supabase";

/**
 * Remembers which guests a message has been sent to (or skipped for) from the
 * Hosts' view, so the ticks are still there next time the send list is opened.
 * One row per guest per message (e.g. "kirtanUpdate", "room", "event:haldi").
 *
 *   GET    ?key=...                            -> { sends: [{ guestId, status, sentTo, at }] }
 *   GET    ?summary=1                          -> { summary: { [key]: sentCount }, lastKey }
 *   POST   { key, guestId, status, sentTo? }   -> marks one guest sent / skipped
 *   DELETE { key, guestId? }                   -> clears one guest, or the whole message
 */
function badKey(key: unknown): boolean {
  return typeof key !== "string" || !key || key.length > 120;
}

export async function GET(req: NextRequest) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (req.nextUrl.searchParams.get("summary")) {
    const { data, error } = await fetchAllRows<{ message_key: string; status: string; updated_at: string }>(
      "message_sends",
      "message_key, status, updated_at",
      ["message_key", "guest_id"]
    );
    if (error) return NextResponse.json({ error: "Could not load sends." }, { status: 500 });
    const summary: Record<string, number> = {};
    let lastKey: string | null = null;
    let lastAt = "";
    for (const r of data || []) {
      if (r.status === "sent") summary[r.message_key] = (summary[r.message_key] || 0) + 1;
      if (r.updated_at > lastAt) {
        lastAt = r.updated_at;
        lastKey = r.message_key;
      }
    }
    return NextResponse.json({ summary, lastKey });
  }
  const key = req.nextUrl.searchParams.get("key");
  if (badKey(key)) return NextResponse.json({ error: "Invalid key." }, { status: 400 });
  const { data, error } = await supabaseAdmin
    .from("message_sends")
    .select("guest_id, status, sent_to, updated_at")
    .eq("message_key", key as string);
  if (error) return NextResponse.json({ error: "Could not load sends." }, { status: 500 });
  return NextResponse.json({
    sends: (data || []).map((r) => ({
      guestId: r.guest_id,
      status: r.status,
      sentTo: r.sent_to,
      at: r.updated_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const guestId = Number(body?.guestId);
  if (!body || badKey(body.key) || !Number.isFinite(guestId) || !["sent", "skipped"].includes(body.status)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const { error } = await supabaseAdmin.from("message_sends").upsert({
    guest_id: guestId,
    message_key: body.key,
    status: body.status,
    sent_to: typeof body.sentTo === "string" ? body.sentTo.slice(0, 60) : null,
    updated_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: "Could not save." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || badKey(body.key)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  let q = supabaseAdmin.from("message_sends").delete().eq("message_key", body.key);
  if (body.guestId !== undefined) {
    const guestId = Number(body.guestId);
    if (!Number.isFinite(guestId)) return NextResponse.json({ error: "Invalid guest." }, { status: 400 });
    q = q.eq("guest_id", guestId);
  }
  const { error } = await q;
  if (error) return NextResponse.json({ error: "Could not clear." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
