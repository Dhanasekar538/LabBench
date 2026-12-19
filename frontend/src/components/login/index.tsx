"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { createBrowserClient } from "@/utils/supabase/browser";
import { AUTHENTICATED_PATH } from "@/utils/routes";

const loginSchema = z.object({
  email: z.string().email("Enter a valid e-mail address"),
  password: z.string().min(1, "Enter your password"),
});

const FORM_ERROR = "Invalid e-mail or password";

const colors = {
  text: "#1a2433",
  border: "#c3ccd8",
  primary: "#1d4ed8",
  primaryDisabled: "#1e3a8a",
  error: "#b42318",
  errorBg: "#fef3f2",
};

const styles: Record<string, CSSProperties> = {
  form: {
    maxWidth: 400,
    border: `1px solid ${colors.border}`,
    borderRadius: 8,
    color: colors.text,
    boxSizing: "border-box",
  },
  h1: { margin: "0 0 16px", fontSize: "1.4rem" },
  label: { display: "block", fontWeight: 600, margin: "16px 0 4px" },
  input: {
    width: "100%",
    padding: "10px 12px",
    border: `1px solid ${colors.border}`,
    borderRadius: 8,
    font: "inherit",
    boxSizing: "border-box",
  },
  inputInvalid: { border: `2px solid ${colors.error}` },
  fieldErr: { color: colors.error, fontSize: "0.9rem", marginTop: 4 },
  formErr: {
    marginTop: 16,
    padding: "8px 16px",
    background: colors.errorBg,
    color: colors.error,
    border: `1px solid ${colors.error}`,
    borderRadius: 8,
  },
  button: {
    marginTop: 24,
    width: "100%",
    padding: 12,
    border: 0,
    borderRadius: 8,
    background: colors.primary,
    color: "#fff",
    font: "inherit",
    fontWeight: 600,
    cursor: "pointer",
  },
};

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        email: flat.email?.[0],
        password: flat.password?.[0],
      });
      return;
    }
    setFieldErrors({});
    setLoading(true);

    const supabase = createBrowserClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error) {
      setLoading(false);
      setFormError(FORM_ERROR);
      return;
    }
    router.push(AUTHENTICATED_PATH.EQUIPMENT);
    router.refresh();
  }

  const describedBy = (id: string, hasField: boolean) =>
    [hasField ? id : null, formError ? "login-error" : null].filter(Boolean).join(" ") || undefined;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-busy={loading}
      className="login-card"
      style={styles.form}
    >
      <h1 style={styles.h1}>Sign in to LabBench</h1>

      <label htmlFor="login-email" style={styles.label}>
        E-mail
      </label>
      <input
        id="login-email"
        name="email"
        type="email"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        readOnly={loading}
        aria-invalid={fieldErrors.email ? true : undefined}
        aria-describedby={describedBy("login-email-err", !!fieldErrors.email)}
        style={{
          ...styles.input,
          ...(fieldErrors.email ? styles.inputInvalid : {}),
        }}
      />
      {fieldErrors.email && (
        <div id="login-email-err" role="alert" style={styles.fieldErr}>
          {fieldErrors.email}
        </div>
      )}

      <label htmlFor="login-password" style={styles.label}>
        Password
      </label>
      <input
        id="login-password"
        name="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        readOnly={loading}
        aria-invalid={fieldErrors.password ? true : undefined}
        aria-describedby={describedBy("login-password-err", !!fieldErrors.password)}
        style={{
          ...styles.input,
          ...(fieldErrors.password ? styles.inputInvalid : {}),
        }}
      />
      {fieldErrors.password && (
        <div id="login-password-err" role="alert" style={styles.fieldErr}>
          {fieldErrors.password}
        </div>
      )}

      {formError && (
        <div id="login-error" role="alert" style={styles.formErr}>
          <strong>Error: </strong>
          <span>{formError}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        style={{
          ...styles.button,
          ...(loading ? { background: colors.primaryDisabled, cursor: "progress" } : {}),
        }}
      >
        {loading ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
