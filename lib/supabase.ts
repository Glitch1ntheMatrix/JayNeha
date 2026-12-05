import "server-only";
import { createClient } from "@supabase/supabase-js";

// This client uses the SERVICE ROLE key and must only ever be imported from
// server-side code (API routes / server components). It bypasses row level
// security, so all authorization checks (guest session, admin session) must
// happen in the API route before this client is used.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables."
  );
}

export const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Supabase returns at most 1000 rows per request, so a plain select() silently drops
// the rest once a table grows past that (rsvp_responses passed 1000 in Dec 2026).
// fetchAllRows pages through the whole table.
export async function fetchAllRows<T>(
  table: string,
  columns: string,
  orderBy: string[]
): Promise<{ data: T[]; error: string | null }> {
  const PAGE = 1000;
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabaseAdmin.from(table).select(columns);
    for (const col of orderBy) q = q.order(col, { ascending: true });
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) return { data: all, error: error.message };
    all.push(...((data || []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return { data: all, error: null };
}
