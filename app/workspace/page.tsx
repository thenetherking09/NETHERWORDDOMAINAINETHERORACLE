import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createConversationAction, deleteConversationAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/sign-in");

  const { data: conversations } = await supabase.from("oracle_conversations")
    .select("id,title,updated_at,last_message_at")
    .eq("user_id", user.id)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(100);

  return (
    <main className="page-shell workspace-shell">
      <header className="topbar"><Link className="wordmark" href="/">✧ NETHERORACLE</Link><div className="topbar-actions"><span className="topbar-note">{user.email}</span><form action="/sign-out" method="post"><button className="signout-button">SIGN OUT</button></form></div></header>
      <section className="workspace-intro"><div><p className="eyebrow">YOUR PRIVATE LIBRARY</p><h1>Welcome <em>back.</em></h1><p className="intro-copy">Your conversations stay yours. Pick up where you left off or begin a new thread.</p><Link className="studio-launch-link" href="/studio">✧ OPEN THE CREATIVE STUDIO ↗</Link></div><form action={createConversationAction}><button className="new-conversation-button">＋ NEW CONVERSATION</button></form></section>
      <section className="conversation-list">
        <div className="list-heading"><h2>CONVERSATIONS</h2><span>{conversations?.length ?? 0} SAVED</span></div>
        {conversations?.length ? conversations.map((conversation) => (
          <article className="conversation-row" key={conversation.id}>
            <Link href={"/workspace/" + conversation.id}><span className="conversation-icon">✧</span><span className="conversation-copy"><strong>{conversation.title}</strong><small>Updated {new Date(conversation.updated_at).toLocaleString()}</small></span><span className="conversation-open">OPEN ↗</span></Link>
            <form action={deleteConversationAction}><input type="hidden" name="conversationId" value={conversation.id} /><button className="delete-conversation" aria-label={"Delete " + conversation.title}>×</button></form>
          </article>
        )) : <div className="no-conversations"><span>✧</span><h2>Your story begins here.</h2><p>No conversations yet. Create your first private Oracle thread.</p></div>}
      </section>
      <footer>NETHERORACLE <span>·</span> PRIVATE CREATIVE WORKSPACE</footer>
    </main>
  );
}
