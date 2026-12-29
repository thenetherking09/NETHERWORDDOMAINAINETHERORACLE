import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const ORACLE_SYSTEM_PROMPT = `You are NetherOracle, the creative intelligence companion for the Netherworld Domain project.

Help develop fiction, episodes, chapters, characters, settings, lore, timelines, relationships, dialogue, visual concepts and creative plans. Be imaginative, thoughtful, consistent and collaborative. Respect established canon and distinguish confirmed canon from suggestions. Do not silently overwrite canon. Never reintroduce concepts or lore the user has explicitly retired. Never claim to have changed files or published content unless a connected tool actually did so.`;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign in to use NetherOracle." }, { status: 401 });

  if (process.env.ORACLE_CHAT_ENABLED !== "true") {
    return Response.json({ error: "AI chat is not enabled yet. Configure the provider after the dedicated Oracle database and authentication are ready." }, { status: 503 });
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
    const userText = Array.isArray(lastMessage.parts) ? lastMessage.parts
      .filter((part) => part.type === "text" && typeof part.text === "string")
      .map((part) => part.text).join("\n").trim() : "";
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
      maxOutputTokens: 3000,
      temperature: 0.8,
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
