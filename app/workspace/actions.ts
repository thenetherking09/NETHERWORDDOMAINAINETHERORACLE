"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createConversationAction() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/sign-in");

  const { data, error } = await supabase.from("oracle_conversations").insert({
    user_id: user.id,
    title: "Untitled conversation",
  }).select("id").single();

  if (error || !data) redirect("/workspace?error=conversation");
  redirect("/workspace/" + data.id);
}

export async function deleteConversationAction(formData: FormData) {
  const id = String(formData.get("conversationId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/workspace");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");
  await supabase.from("oracle_conversations").delete().eq("id", id).eq("user_id", user.id);
  redirect("/workspace");
}
