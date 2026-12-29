import { OracleChat } from "@/components/oracle-chat";

export default function Home() {
  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="wordmark" href="/" aria-label="NetherOracle home"><span>✧</span> NETHERORACLE</a>
        <div className="topbar-note">CREATIVE INTELLIGENCE · PRIVATE WORKSPACE</div>
      </header>
      <section className="intro">
        <p className="eyebrow">THE DOMAIN'S CREATIVE INTELLIGENCE</p>
        <h1>Every world begins<br /><em>with a question.</em></h1>
        <p className="intro-copy">Develop stories, shape characters, explore ideas and build worlds with an intelligence designed for your creative work.</p>
      </section>
      <OracleChat />
      <footer> NETHERORACLE <span>·</span> A CREATIVE WORKSPACE FOR NETHERWORLD DOMAIN</footer>
    </main>
  );
}
