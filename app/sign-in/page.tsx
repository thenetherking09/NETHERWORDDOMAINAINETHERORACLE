import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signInAction, signUpAction } from "./actions";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ error?: string; message?: string }> };

export default async function SignInPage({ searchParams }: Props) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/workspace");
  const params = await searchParams;

  return (
    <main className="page-shell auth-shell">
      <header className="topbar"><Link className="wordmark" href="/">✧ NETHERORACLE</Link><div className="topbar-note">MEMBER ACCESS</div></header>
      <section className="auth-card">
        <p className="eyebrow">A PRIVATE CREATIVE WORKSPACE</p>
        <h1>Enter your <em>world.</em></h1>
        <p className="intro-copy">Sign in to continue your conversations and keep your creative work together.</p>
        {params.error ? <p className="error-message" role="alert">{params.error}</p> : null}
        {params.message ? <p className="success-message" role="status">{params.message}</p> : null}
        <form action={signInAction} className="auth-form">
          <label htmlFor="signin-email">EMAIL</label><input id="signin-email" name="email" type="email" autoComplete="email" required maxLength={254} />
          <label htmlFor="signin-password">PASSWORD</label><input id="signin-password" name="password" type="password" autoComplete="current-password" required minLength={8} maxLength={128} />
          <button type="submit">SIGN IN <span>↗</span></button>
        </form>
        <div className="auth-divider"><span>NEW TO NETHERORACLE</span></div>
        <form action={signUpAction} className="auth-form">
          <label htmlFor="signup-email">EMAIL</label><input id="signup-email" name="email" type="email" autoComplete="email" required maxLength={254} />
          <label htmlFor="signup-password">CREATE PASSWORD</label><input id="signup-password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} />
          <button type="submit" className="secondary-auth-button">CREATE ACCOUNT</button>
        </form>
        <small className="auth-note">Email confirmation may be required before your first sign-in.</small>
      </section>
      <footer>NETHERORACLE <span>·</span> PRIVATE MEMBER ACCESS</footer>
    </main>
  );
}
