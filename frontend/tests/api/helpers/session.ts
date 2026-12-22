import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { createServerClient } from "@supabase/ssr";

// One Supabase sign-in per synthetic user, shared by every test file and by re-runs, so the
// api tier stays under the Auth rate limit. The cache holds live tokens: it lives in the OS
// temp folder (outside the repo) and is never logged.
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const DIR = join(tmpdir(), "labbench-api-sessions");
// A cached token must outlive a whole run.
const MIN_SECONDS_LEFT = 15 * 60;

function clientFor(jar: Map<string, string>) {
  return createServerClient(URL_, ANON, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
}

const fileFor = (email: string) =>
  join(DIR, `${createHash("sha256").update(`${URL_}|${email}`).digest("hex")}.json`);

const toSession = (jar: Map<string, string>, supabase: ReturnType<typeof clientFor>) => ({
  supabase,
  cookie: [...jar].map(([n, v]) => `${n}=${v}`).join("; "),
});

/** The cached session if Auth still accepts it (for `authUserId`, when given), else null. */
export async function cachedSession(email: string, authUserId?: string) {
  let jar: Map<string, string>;
  try {
    jar = new Map(JSON.parse(readFileSync(fileFor(email), "utf8")) as [string, string][]);
  } catch {
    return null;
  }
  const supabase = clientFor(jar);
  const { data } = await supabase.auth.getSession();
  // Token expiry is real time, not the app's injectable clock.
  const nowSeconds = (performance.timeOrigin + performance.now()) / 1000;
  if (!data.session?.expires_at || data.session.expires_at - nowSeconds < MIN_SECONDS_LEFT) {
    return null;
  }
  const user = await supabase.auth.getUser();
  if (user.error || (authUserId && user.data.user.id !== authUserId)) return null;
  return toSession(jar, supabase);
}

export async function session(email: string) {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  // Test files run in parallel: a lock stops two of them signing the same user in at once.
  const lock = `${fileFor(email)}.lock`;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      await sleep(200);
    }
  }
  try {
    const cached = await cachedSession(email);
    if (cached) return cached;
    const jar = new Map<string, string>();
    const supabase = clientFor(jar);
    const { error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD });
    if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
    const tmp = `${fileFor(email)}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify([...jar]), { mode: 0o600 });
    renameSync(tmp, fileFor(email));
    return toSession(jar, supabase);
  } finally {
    try {
      rmdirSync(lock);
    } catch {
      // already released
    }
  }
}

export const signIn = async (email: string): Promise<string> => (await session(email)).cookie;
