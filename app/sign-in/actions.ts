"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function safeMessage(value: string) {
  return encodeURIComponent(value.slice(0, 180));
}

export async function signInAction(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || password.length < 8) redirect("/sign-in?error=" + safeMessage("Enter a valid email and password of at least 8 characters."));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/sign-in?error=" + safeMessage(error.message));
  redirect("/workspace");
}

export async function signUpAction(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || password.length < 10) redirect("/sign-in?error=" + safeMessage("Use a valid email and a password with at least 10 characters."));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: new URL("/auth/callback", process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").toString() },
  });
  if (error) redirect("/sign-in?error=" + safeMessage(error.message));
  if (data.session) redirect("/workspace");
  redirect("/sign-in?message=" + safeMessage("Check your email to confirm your NetherOracle account."));
}
