import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

// Synthetic fixtures for tests that change balances or bookings. Every row created here
// carries a story-block id (U-USnnn-xx, G-USnnn-xx, L-USnnn-xx) and is the only data deleted.
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;

export function serviceClient(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY must be set for the API tests");
  return createClient(URL_, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface Fixture {
  userId: string;
  groupId: string;
  email: string;
  authUserId: string;
  cookie: string;
}

export interface FixtureOptions {
  story: string; // e.g. "US005"
  n: number;
  balance: number;
  period?: string;
  /** Imaging cert expiry (ISO date). Omit for no certification row. */
  imagingExpires?: string | null;
}

const pad = (n: number) => String(n).padStart(2, "0");

async function signIn(email: string): Promise<string> {
  const jar = new Map<string, string>();
  const supabase = createServerClient(URL_, ANON, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
}

/**
 * Clears this fixture's own bookings, ledger rows, certifications and activity events.
 * service_role has no DELETE grant on public.profiles, so the profile (and its auth user and
 * group) is kept when the delete is denied and reused by the next run. Returns true when the
 * profile was removed.
 */
async function clearOwnRows(
  userId: string,
  groupId: string,
  authUserId?: string,
): Promise<boolean> {
  const db = serviceClient();
  const bookings = await db.from("bookings").select("booking_id").eq("user_id", userId);
  const ids = (bookings.data ?? []).map((b) => b.booking_id as string);
  const steps = [
    ids.length ? await db.from("activity_log").delete().in("entity_id", ids) : null,
    await db.from("credit_ledger").delete().eq("group_id", groupId),
    await db.from("bookings").delete().eq("user_id", userId),
    await db.from("certifications").delete().eq("user_id", userId),
  ];
  for (const s of steps) if (s?.error) throw new Error(`cleanup: ${s.error.message}`);
  const prof = await db.from("profiles").delete().eq("user_id", userId);
  if (prof.error) {
    if (prof.error.code === "42501") return false;
    throw new Error(`cleanup profiles: ${prof.error.message}`);
  }
  if (authUserId) await db.auth.admin.deleteUser(authUserId);
  const g = await db.from("lab_groups").delete().eq("group_id", groupId);
  if (g.error) throw new Error(`cleanup lab_groups: ${g.error.message}`);
  return true;
}

export async function createFixture(opts: FixtureOptions): Promise<Fixture> {
  const db = serviceClient();
  const tag = `${opts.story}-${pad(opts.n)}`;
  const userId = `U-${tag}`;
  const groupId = `G-${tag}`;
  const email = `${opts.story.toLowerCase()}-${pad(opts.n)}@labbench.test`;

  const existing = await db
    .from("profiles")
    .select("auth_user_id")
    .eq("user_id", userId)
    .maybeSingle();
  await clearOwnRows(userId, groupId, undefined).catch(() => false);

  const g = await db
    .from("lab_groups")
    .upsert({ group_id: groupId, name: `Test group ${tag}`, monthly_credits: opts.balance });
  if (g.error) throw new Error(`lab_groups: ${g.error.message}`);

  let authUserId = existing.data?.auth_user_id as string | undefined;
  if (authUserId) {
    // Reused profile from an earlier run: make sure its auth user still signs in.
    const upd = await db.auth.admin.updateUserById(authUserId, {
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    if (upd.error) throw new Error(`reused auth user ${email}: ${upd.error.message}`);
  } else {
    const created = await db.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    authUserId = created.data.user?.id;
    if (!authUserId) throw new Error(`auth user: ${created.error?.message ?? "not created"}`);
    const p = await db.from("profiles").insert({
      user_id: userId,
      auth_user_id: authUserId,
      email,
      display_name: `Test Researcher ${tag}`,
      role: "Researcher",
      group_id: groupId,
    });
    if (p.error) throw new Error(`profiles: ${p.error.message}`);
  }

  if (opts.imagingExpires) {
    const c = await db.from("certifications").upsert({
      user_id: userId,
      category: "Imaging",
      granted_on: "2024-01-31",
      expires_on: opts.imagingExpires,
    });
    if (c.error) throw new Error(`certifications: ${c.error.message}`);
  }

  const l = await db.from("credit_ledger").upsert({
    entry_id: `L-${tag}`,
    group_id: groupId,
    period: opts.period ?? "2026-03",
    entry_type: "Allocation",
    amount: opts.balance,
    booking_id: null,
  });
  if (l.error) throw new Error(`credit_ledger: ${l.error.message}`);

  return { userId, groupId, email, authUserId, cookie: await signIn(email) };
}

/** Deletes only the rows owned by this fixture (see clearOwnRows for the profile caveat). */
export async function removeFixture(f: Fixture): Promise<void> {
  await clearOwnRows(f.userId, f.groupId, f.authUserId);
}

export async function balanceOf(groupId: string, period = "2026-03"): Promise<number> {
  const r = await serviceClient()
    .from("credit_ledger")
    .select("amount")
    .eq("group_id", groupId)
    .eq("period", period);
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []).reduce((s, row) => s + Number(row.amount), 0);
}
