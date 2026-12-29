"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createProjectAction(formData: FormData) {
  const title = String(formData.get("title") || "").trim();
  const premise = String(formData.get("premise") || "").trim();
  const genre = String(formData.get("genre") || "").trim();
  const storyFormat = String(formData.get("storyFormat") || "novel");
  if (!title || title.length > 160) redirect("/studio?error=title");
  if (!["novel","series","screenplay","episodic","short_story","worldbuilding"].includes(storyFormat)) redirect("/studio?error=format");

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/sign-in");

  const { data: project, error } = await supabase.from("oracle_projects")
    .insert({ user_id: user.id, title, premise, genre, story_format: storyFormat })
    .select("id").single();
  if (error || !project) redirect("/studio?error=create");

  const { error: bibleError } = await supabase.from("oracle_story_bibles")
    .insert({ project_id: project.id, user_id: user.id });
  if (bibleError) {
    await supabase.from("oracle_projects").delete().eq("id", project.id).eq("user_id", user.id);
    redirect("/studio?error=create");
  }
  redirect("/studio/" + project.id);
}

export async function updateProjectStatusAction(formData: FormData) {
  const id = String(formData.get("projectId") || "");
  const status = String(formData.get("status") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["developing","active","completed","archived"].includes(status)) redirect("/studio");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");
  await supabase.from("oracle_projects").update({ status }).eq("id", id).eq("user_id", user.id);
  redirect("/studio");
}
