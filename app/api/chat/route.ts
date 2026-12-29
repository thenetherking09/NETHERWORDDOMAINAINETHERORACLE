import { convertToModelMessages, streamText, type UIMessage } from "ai";

export const runtime = "nodejs";
export const maxDuration = 60;

const ORACLE_SYSTEM_PROMPT = `You are NetherOracle, the creative intelligence companion for the Netherworld Domain project.

Your purpose is to help the user develop fiction, episodes, chapters, characters, settings, lore, timelines, relationships, dialogue, visual concepts and creative plans.

Be imaginative, thoughtful, consistent and collaborative. Ask a concise clarifying question only when an essential detail is missing. Respect the user's established canon and distinguish confirmed canon from suggestions. Do not silently overwrite canon. When proposing changes, explain that they are proposals until accepted.

Use clear formatting for long creative outputs. Match the requested genre, voice, intensity and length. Never claim to have saved, published, uploaded or changed project files unless a connected tool actually did so. You have no access to the user's repositories or files unless a tool is explicitly provided.

Do not reintroduce retired concepts or lore that the user has explicitly removed. Do not invent an existing project fact and present it as established canon.`;

export async function POST(request: Request) {
  if (process.env.ORACLE_CHAT_ENABLED !== "true") {
    return Response.json({ error: "Oracle chat is not enabled yet. Configure the access layer before opening AI requests." }, { status: 503 });
  }
  if (!process.env.AI_GATEWAY_API_KEY || !process.env.ORACLE_MODEL) {
    return Response.json({ error: "The AI provider is not configured. Set AI_GATEWAY_API_KEY and ORACLE_MODEL." }, { status: 503 });
  }

  try {
    const body = await request.json() as { messages?: UIMessage[] };
    if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 60) {
      return Response.json({ error: "A conversation with 1–60 messages is required." }, { status: 400 });
    }
    const totalText = body.messages.reduce((total, message) => total + (Array.isArray(message.parts)
      ? message.parts.reduce((sum, part) => sum + (part.type === "text" && typeof part.text === "string" ? part.text.length : 0), 0)
      : 0), 0);
    if (totalText > 60000) return Response.json({ error: "This conversation is too long. Start a new conversation or shorten your message." }, { status: 413 });

    const result = streamText({
      model: process.env.ORACLE_MODEL,
      system: ORACLE_SYSTEM_PROMPT,
      messages: await convertToModelMessages(body.messages),
      maxOutputTokens: 3000,
      temperature: 0.8,
    });
    return result.toUIMessageStreamResponse();
  } catch {
    return Response.json({ error: "The Oracle could not process this request. Please retry." }, { status: 400 });
  }
}
