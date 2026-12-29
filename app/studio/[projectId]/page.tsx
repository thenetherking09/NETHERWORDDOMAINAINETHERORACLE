import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ projectId: string }> };

const modules = [
  {name:"Novel Bible",desc:"World, rules, history, tone and canon.",href:"bible",symbol:"◈",state:"FOUNDATION"},
  {name:"Character Forge",desc:"Profiles, motivations, POV and character arcs.",href:"characters",symbol:"♙",state:"CAST"},
  {name:"Director",desc:"Episode goals, cast, controls, beats and auto-write.",href:"director",symbol:"✧",state:"EPISODES"},
  {name:"Chapter & Scene Studio",desc:"Outlines, scene cards, drafts and dialogue.",href:"chapters",symbol:"▤",state:"DRAFTING"},
  {name:"Timeline",desc:"Chronology, cause and effect, story events.",href:"timeline",symbol:"◷",state:"CONTINUITY"},
  {name:"Relationships",desc:"Connections, tensions, secrets and dynamics.",href:"relationships",symbol:"⌘",state:"CAST DYNAMICS"},
  {name:"Revision History",desc:"Snapshots, compare and recover earlier versions.",href:"revisions",symbol:"↶",state:"RECOVERY"},
  {name:"Idea Lab",desc:"Expand a spark into story directions and possibilities.",href:"ideas",symbol:"✺",state:"BRAINSTORM"},
];

export default async function ProjectHome({params}:Props) {
  const {projectId}=await params;
  if(!/^[0-9a-f-]{36}$/i.test(projectId)) notFound();
  const supabase=await createClient();
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user) redirect("/sign-in");
  const {data:project}=await supabase.from("oracle_projects").select("id,title,premise,genre,tone,story_format,status").eq("id",projectId).eq("user_id",user.id).single();
  if(!project) notFound();
  const [{count:characters},{count:chapters},{count:events}]=await Promise.all([
    supabase.from("oracle_characters").select("*",{count:"exact",head:true}).eq("project_id",projectId).eq("user_id",user.id),
    supabase.from("oracle_chapters").select("*",{count:"exact",head:true}).eq("project_id",projectId).eq("user_id",user.id),
    supabase.from("oracle_timeline_events").select("*",{count:"exact",head:true}).eq("project_id",projectId).eq("user_id",user.id)
  ]);
  return <main className="page-shell project-home-shell">
    <header className="topbar"><Link className="wordmark" href="/"><span>✧</span>NETHERORACLE</Link><div className="topbar-actions"><Link className="back-link" href="/studio">← ALL PROJECTS</Link><form action="/sign-out" method="post"><button className="signout-button">SIGN OUT</button></form></div></header>
    <section className="project-hero"><p className="eyebrow">{project.story_format.replace("_"," ").toUpperCase()} · {project.status.toUpperCase()}</p><h1>{project.title}</h1><p>{project.premise || "Your story universe. Begin with the foundations, or jump directly into the Director."}</p><div className="project-stats"><div><strong>{characters??0}</strong><span>CHARACTERS</span></div><div><strong>{chapters??0}</strong><span>CHAPTERS</span></div><div><strong>{events??0}</strong><span>TIMELINE EVENTS</span></div></div></section>
    <section className="module-grid">{modules.map((module,index)=><Link className="module-card" href={"/studio/"+projectId+"/"+module.href} key={module.href}><div className="module-card-top"><span>{module.symbol}</span><small>{module.state}</small></div><h2>{module.name}</h2><p>{module.desc}</p><div className="module-open">OPEN MODULE ↗</div></Link>)}</section>
    <footer>NETHERORACLE <span>·</span> {project.title.toUpperCase()}</footer>
  </main>;
}
