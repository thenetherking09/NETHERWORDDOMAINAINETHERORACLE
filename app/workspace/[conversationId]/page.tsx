import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { OracleChat } from "@/components/oracle-chat";
import { deleteConversationAction } from "../actions";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ conversationId: string }> };

export default async function ConversationPage({ params }: Props) {
  const { conversationId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) notFound();
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/sign-in");

  const { data: conversation } = await supabase.from("oracle_conversations")
    .select("id,title").eq("id", conversationId).eq("user_id", user.id).single();
  if (!conversation) notFound();

  const { data: rows } = await supabase.from("oracle_messages")
    .select("id,role,content,created_at").eq("conversation_id", conversationId)
    .eq("user_id", user.id).order("created_at", { ascending: true }).limit(200);

  const initialMessages = (rows || []).map((row) => ({
    id: row.id,
    role: row.role as "user" | "assistant",
    parts: [{ type: "text" as const, text: row.content }],
  }));

  return (
    <main className="page-shell conversation-shell">
      <header className="topbar"><Link className="wordmark" href="/">✧ NETHERORACLE</Link><div className="topbar-actions"><Link className="back-link" href="/workspace">← ALL CONVERSATIONS</Link><form action="/sign-out" method="post"><button className="signout-button">SIGN OUT</button></form></div></header>
      <div className="conversation-page-heading"><div><p className="eyebrow">PRIVATE CONVERSATION</p><h1>{conversation.title}</h1></div><form action={deleteConversationAction}><input type="hidden" name="conversationId" value={conversation.id} /><button className="delete-thread-button">DELETE THREAD</button></form></div>
      <OracleChat key={conversation.id} conversationId={conversation.id} initialMessages={initialMessages} />
    </main>
  );
}
