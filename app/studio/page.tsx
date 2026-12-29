import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createProjectAction } from "./actions";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ error?: string }> };

const formats = [
  ["novel","Novel"],["series","Series"],["screenplay","Screenplay"],
  ["episodic","Episodic"],["short_story","Short story"],["worldbuilding","Worldbuilding"]
];

export default async function StudioPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/sign-in");
  const { data: projects } = await supabase.from("oracle_projects")
    .select("id,title,premise,genre,story_format,status,updated_at")
    .eq("user_id", user.id).neq("status","archived")
    .order("updated_at",{ascending:false}).limit(100);

  return <main className="page-shell studio-shell">
    <header className="topbar"><Link className="wordmark" href="/"><span>✧</span>NETHERORACLE</Link><div className="topbar-actions"><Link className="back-link" href="/workspace">CONVERSATIONS</Link><form action="/sign-out" method="post"><button className="signout-button">SIGN OUT</button></form></div></header>
    <section className="studio-hero"><div><p className="eyebrow">THE CREATIVE STUDIO</p><h1>Every world begins<br/>with <em>a possibility.</em></h1><p className="intro-copy">Build the story bible, shape your cast, map the timeline, direct every chapter and explore ideas without limits.</p></div><div className="studio-mark">✧</div></section>
    <section className="studio-grid">
      <div className="studio-projects"><div className="studio-section-heading"><div><p className="eyebrow">YOUR UNIVERSES</p><h2>Story projects</h2></div><span>{projects?.length ?? 0} PROJECTS</span></div>
        {projects?.length ? <div className="project-cards">{projects.map(project=><Link className="project-card" href={"/studio/"+project.id} key={project.id}><div className="project-card-top"><span>{project.story_format.replace("_"," ").toUpperCase()}</span><span className={"project-status "+project.status}>{project.status.toUpperCase()}</span></div><h3>{project.title}</h3><p>{project.premise || "A new world waiting to be discovered."}</p><div className="project-card-foot"><span>{project.genre || "Unclassified"}</span><span>OPEN STUDIO ↗</span></div></Link>)}</div> : <div className="studio-empty"><span>✧</span><h3>Your first universe is waiting.</h3><p>Create a project to begin its bible, cast, chapters and timeline.</p></div>}
      </div>
      <aside className="create-project-panel"><p className="eyebrow">START SOMETHING NEW</p><h2>Create a story</h2><p className="panel-copy">Start with a title and a spark. You can shape every detail later.</p>
        {error ? <p className="studio-error" role="alert">{error==="title"?"Add a title (up to 160 characters).":"The project could not be created. Please try again."}</p> : null}
        <form action={createProjectAction} className="project-form">
          <label htmlFor="project-title">PROJECT TITLE</label><input id="project-title" name="title" maxLength={160} placeholder="The name of your world…" required/>
          <label htmlFor="project-format">STORY FORMAT</label><select id="project-format" name="storyFormat" defaultValue="novel">{formats.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
          <label htmlFor="project-genre">GENRE / BLEND</label><input id="project-genre" name="genre" maxLength={120} placeholder="Fantasy, romance, thriller…"/>
          <label htmlFor="project-premise">THE SPARK</label><textarea id="project-premise" name="premise" rows={5} maxLength={5000} placeholder="A character, a question, a world, a scene, a feeling…"/>
          <button type="submit">CREATE UNIVERSE <span>↗</span></button>
        </form>
      </aside>
    </section>
    <section className="studio-capabilities"><div><span>01</span><strong>IDEA LAB</strong><small>Premises, hooks, possibilities</small></div><div><span>02</span><strong>NOVEL BIBLE</strong><small>World rules and canon</small></div><div><span>03</span><strong>CHARACTER FORGE</strong><small>Cast, motives and arcs</small></div><div><span>04</span><strong>DIRECTOR</strong><small>Episodes, beats and scenes</small></div><div><span>05</span><strong>REVISION ROOM</strong><small>Versions and recovery</small></div></section>
    <footer>NETHERORACLE <span>·</span> THE CREATIVE STUDIO</footer>
  </main>;
}
