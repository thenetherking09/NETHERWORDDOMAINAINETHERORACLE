import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const emailOtpTypes: EmailOtpType[] = [
  "signup",
  "email",
  "magiclink",
  "recovery",
  "invite",
  "email_change",
];

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const requestedType = url.searchParams.get("type");
  const authError = url.searchParams.get("error_description") || url.searchParams.get("error");

  if (authError) {
    const destination = new URL("/sign-in", url.origin);
    destination.searchParams.set("error", "The confirmation link is invalid or has expired. Request a fresh confirmation email and try again.");
    return NextResponse.redirect(destination);
  }

  const supabase = await createClient();
  let error: { message: string } | null = null;

  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (
    tokenHash &&
    requestedType &&
    emailOtpTypes.includes(requestedType as EmailOtpType)
  ) {
    ({ error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: requestedType as EmailOtpType,
    }));
  } else {
    error = { message: "Missing or unsupported confirmation token." };
  }

  if (!error) {
    return NextResponse.redirect(new URL("/workspace", url.origin));
  }

  const destination = new URL("/sign-in", url.origin);
  destination.searchParams.set(
    "error",
    "The confirmation link is invalid or has expired. Request a fresh confirmation email and try again.",
  );
  return NextResponse.redirect(destination);
}
