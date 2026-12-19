// LAB-1 / T-005: seed auth users and profiles U-01..U-07 from the package CSV.
// Run from frontend/ with env set: NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL),
// SUPABASE_SERVICE_ROLE_KEY, SEED_USER_PASSWORD. Optional: SEED_PROFILES_CSV.
// Idempotent: existing profiles are skipped; nothing is overwritten.
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

type SeedRow = {
  user_id: string;
  email: string;
  display_name: string;
  role: string;
  group_id: string | null;
};

const ROLES = ["Researcher", "Lab Manager", "Lab Technician", "Auditor"];

function findCsv(): string {
  const override = process.env.SEED_PROFILES_CSV;
  if (override) return resolve(override);
  let dir = process.cwd();
  for (let i = 0; i < 8; i += 1) {
    const candidate = join(dir, "LABBENCH_PACKAGE", "seed", "profiles.csv");
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error("profiles.csv not found; set SEED_PROFILES_CSV");
}

function parseCsv(text: string): SeedRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const header = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      rec[h] = cells[i] ?? "";
    });
    if (!ROLES.includes(rec.role)) {
      throw new Error(`Unknown role for ${rec.user_id}: ${rec.role}`);
    }
    return {
      user_id: rec.user_id,
      email: rec.email,
      display_name: rec.display_name,
      role: rec.role,
      group_id: rec.group_id === "" ? null : rec.group_id,
    };
  });
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

async function main(): Promise<void> {
  const url = process.env.SUPABASE_URL ?? requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const password = requireEnv("SEED_USER_PASSWORD");

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const rows = parseCsv(readFileSync(findCsv(), "utf8"));

  async function findAuthIdByEmail(email: string): Promise<string | null> {
    for (let page = 1; page <= 20; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const hit = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
      if (hit) return hit.id;
      if (data.users.length < 200) break;
    }
    return null;
  }

  for (const row of rows) {
    const { data: existing, error: selErr } = await admin
      .from("profiles")
      .select("user_id")
      .eq("user_id", row.user_id)
      .maybeSingle();
    if (selErr) throw selErr;
    if (existing) {
      process.stdout.write(`skip ${row.user_id} (profile exists)` + "\n");
      continue;
    }

    let authId = await findAuthIdByEmail(row.email);
    if (!authId) {
      const { data, error } = await admin.auth.admin.createUser({
        email: row.email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) throw error ?? new Error(`createUser failed for ${row.user_id}`);
      authId = data.user.id;
    }

    const { error: insErr } = await admin.from("profiles").insert({
      user_id: row.user_id,
      auth_user_id: authId,
      email: row.email,
      display_name: row.display_name,
      role: row.role,
      group_id: row.group_id,
    });
    if (insErr) throw insErr;
    process.stdout.write(`created ${row.user_id}` + "\n");
  }
}

function describeError(err: unknown): string {
  if (typeof err === "object" && err !== null) {
    const e = err as { message?: unknown; code?: unknown };
    const message = typeof e.message === "string" && e.message !== "" ? e.message : null;
    const code = typeof e.code === "string" || typeof e.code === "number" ? String(e.code) : null;
    if (message && code) return `${message} (code ${code})`;
    if (message) return message;
    if (code) return `seed failed (code ${code})`;
  }
  return "seed failed";
}

main().catch((err: unknown) => {
  console.error(describeError(err));
  process.exit(1);
});
