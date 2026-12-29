"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function SignInForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      router.replace("/workspace");
      router.refresh();
    } catch {
      setError("Sign-in could not connect. Please refresh and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="auth-form">
      <label htmlFor="signin-email">EMAIL</label>
      <input id="signin-email" name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
      <label htmlFor="signin-password">PASSWORD</label>
      <input id="signin-password" name="password" type="password" autoComplete="current-password" required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
      {error ? <p className="error-message" role="alert">{error}</p> : null}
      <button type="submit" disabled={pending}>{pending ? "SIGNING IN…" : "SIGN IN"} <span>↗</span></button>
    </form>
  );
}
