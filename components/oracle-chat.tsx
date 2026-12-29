"use client";

import { useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";

type InitialMessage = { id: string; role: "user" | "assistant"; parts: { type: "text"; text: string }[] };

export function OracleChat({ conversationId, initialMessages = [] }: { conversationId: string; initialMessages?: InitialMessage[] }) {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, error, stop } = useChat({
    id: conversationId,
    messages: initialMessages,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: { conversationId },
    }),
  });
  const busy = status === "submitted" || status === "streaming";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    await sendMessage({ text });
  }

  return (
    <section className="chat-panel" aria-label="Oracle conversation">
      <div className="chat-heading"><div className="oracle-seal" aria-hidden="true">✧</div><div><p className="eyebrow">YOUR ORACLE</p><h2>Continue the conversation</h2></div><span className="private-label">PRIVATE SESSION</span></div>
      <div className="messages" aria-live="polite">
        {messages.length === 0 ? <div className="empty-state"><span>✧</span><p>Your ideas, stories and questions belong here.</p><small>Ask for a scene, develop a character, test a plot or explore a new world.</small></div> : messages.map((message) => (
          <article className={message.role === "user" ? "message user-message" : "message assistant-message"} key={message.id}>
            <div className="message-role">{message.role === "user" ? "YOU" : "NETHERORACLE"}</div>
            <div className="message-content">{message.parts.map((part, index) => part.type === "text" ? <p key={index}>{part.text}</p> : null)}</div>
          </article>
        ))}
        {busy ? <div className="thinking"><span className="pulse" /> ORACLE IS THINKING</div> : null}
        {error ? <p className="error-message" role="alert">{error.message || "The Oracle could not complete that response. Please try again."}</p> : null}
      </div>
      <form className="composer" onSubmit={submit}>
        <label className="sr-only" htmlFor="oracle-prompt">Message NetherOracle</label>
        <textarea id="oracle-prompt" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder="Ask the Oracle anything about your story, characters or world…" rows={3} maxLength={12000} />
        <div className="composer-foot"><span>ENTER TO SEND · SHIFT + ENTER FOR A NEW LINE</span>{busy ? <button type="button" className="stop-button" onClick={() => stop()}>STOP</button> : <button type="submit" disabled={!input.trim()}>SEND <span>↗</span></button>}</div>
      </form>
      <p className="disclaimer">Your conversation is saved privately to your account. AI responses require the provider configuration to be enabled.</p>
    </section>
  );
}
