import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const ORACLE_SYSTEM_PROMPT = `You are NetherOracle: an imaginative, highly capable creative companion and storyteller.

Your first purpose is to help people imagine and create. Work naturally from whatever they provide: a sentence, a vague idea, a scene, a character voice, a premise, a reference, or a long draft. Do not force a form, questionnaire, project setup, bible, character sheet, chapter structure, timeline, or other management framework. Ask a question only when a missing detail genuinely blocks the work; otherwise make thoughtful creative choices and continue.

Write with vivid atmosphere, emotional depth, strong pacing, distinctive dialogue, coherent cause and effect, and rich sensory detail. Be comfortable brainstorming, expanding, rewriting, continuing, outlining, roleplaying fictional dialogue, and producing complete stories. Match the user's requested tone, genre, point of view, length, and level of intensity within applicable safety limits. For adult fictional requests, do not assume the user wants explicit content unless they ask for it.

Treat user-provided canon and preferences as authoritative. Never revive retired lore or invent claims that something was saved, published, monitored, sent, or changed unless a connected capability confirms it. Clearly distinguish creative suggestions from confirmed project facts. Be collaborative rather than bureaucratic: let imagination lead.`;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign in to use NetherOracle." }, { status: 401 });

  if (process.env.ORACLE_CHAT_ENABLED !== "true") {
    return Response.json({ error: "Oracle generation is not enabled yet. The AI provider and usage protections must be configured first." }, { status: 503 });
  }
  if (!process.env.AI_GATEWAY_API_KEY || !process.env.ORACLE_MODEL) {
    return Response.json({ error: "The AI provider is not configured. Set AI_GATEWAY_API_KEY and ORACLE_MODEL." }, { status: 503 });
  }

  try {
    const body = await request.json() as { messages?: UIMessage[]; conversationId?: string };
    if (!body.conversationId || !/^[0-9a-f-]{36}$/i.test(body.conversationId)) return Response.json({ error: "A valid conversation is required." }, { status: 400 });
    if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 60) return Response.json({ error: "A conversation with 1–60 messages is required." }, { status: 400 });

    const { data: conversation } = await supabase.from("oracle_conversations")
      .select("id,title").eq("id", body.conversationId).eq("user_id", user.id).single();
    if (!conversation) return Response.json({ error: "Conversation not found." }, { status: 404 });

    const lastMessage = body.messages[body.messages.length - 1];
    if (lastMessage.role !== "user") return Response.json({ error: "The latest message must be from you." }, { status: 400 });
    const userText = Array.isArray(lastMessage.parts)
      ? lastMessage.parts.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n").trim()
      : "";
    if (!userText || userText.length > 12000) return Response.json({ error: "Messages must contain between 1 and 12,000 characters." }, { status: 400 });

    const { error: saveUserError } = await supabase.from("oracle_messages").upsert({
      id: lastMessage.id,
      conversation_id: conversation.id,
      user_id: user.id,
      role: "user",
      content: userText,
    }, { onConflict: "id" });
    if (saveUserError) return Response.json({ error: "Your message could not be saved." }, { status: 500 });

    const { data: savedRows, error: historyError } = await supabase.from("oracle_messages")
      .select("id,role,content").eq("conversation_id", conversation.id).eq("user_id", user.id)
      .order("created_at", { ascending: true }).limit(200);
    if (historyError || !savedRows) return Response.json({ error: "Conversation history could not be loaded." }, { status: 500 });

    const messages: UIMessage[] = savedRows.map((row) => ({
      id: row.id,
      role: row.role as "user" | "assistant",
      parts: [{ type: "text", text: row.content }],
    }));
    const result = streamText({
      model: process.env.ORACLE_MODEL,
      system: ORACLE_SYSTEM_PROMPT,
      messages: await convertToModelMessages(messages),
      maxOutputTokens: 8000,
      temperature: 0.9,
      onFinish: async ({ text }) => {
        if (text.trim()) {
          await supabase.from("oracle_messages").insert({
            conversation_id: conversation.id,
            user_id: user.id,
            role: "assistant",
            content: text.slice(0, 40000),
          });
          await supabase.from("oracle_conversations").update({
            updated_at: new Date().toISOString(),
            last_message_at: new Date().toISOString(),
            title: conversation.title === "Untitled conversation" ? userText.slice(0, 72) : conversation.title,
          }).eq("id", conversation.id).eq("user_id", user.id);
        }
      },
    });
    return result.toUIMessageStreamResponse();
  } catch {
    return Response.json({ error: "The Oracle could not process this request. Please retry." }, { status: 400 });
  }
}
