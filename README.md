# NetherOracle

NetherOracle is the creative assistant and operations companion for Netherworld Domain. Its interface should feel like a natural conversation, not a project-management system.

## Product direction

### 1. Creative assistant
- Open-ended, Gemini-style story generation and brainstorming.
- Start from a sentence, idea, draft, scene, or prompt; no required project setup or structured writing parameters.
- Continue, expand, rewrite, imagine, and write complete stories in the voice and direction requested by the user.
- Respect user-provided canon and never revive retired lore.

### 2. Website and Telegram monitoring
- Receive Telegram bot updates through a verified webhook.
- Receive website activity events through a signed server-to-server endpoint.
- Persist events, surface important activity in Oracle, and send Telegram alerts.
- Monitoring must run through durable scheduled/event infrastructure; do not rely on an in-memory process or a browser tab.
- Never expose bot tokens, signing secrets, or privileged database credentials.

### 3. Public Library
- Members can submit stories.
- Admin/moderator review is required before publication.
- Published stories are public and discoverable.
- Store approved story source in the GitHub repository where practical; database records track publication and repository revision.

### 4. Gallery sales showcase
- Read eligible image/video previews from the main Netherworld Domain gallery through a controlled integration.
- Show previews to customers with a verified purchase entitlement.
- Keep original media in the main repository where practical. Do not copy paid originals into a public Oracle bundle.
- Enforce purchase access on the server, not only in the UI.

## Deliberately out of scope

Do not build story projects, novel bibles, character databases, chapter/scene managers, relationship graphs, timelines, revision snapshot systems, or a Creative Studio dashboard.

## Current foundation

- Next.js App Router and TypeScript.
- AI SDK streaming chat through Vercel AI Gateway.
- Dedicated Supabase project for Oracle identity and private conversations.
- Supabase row-level security on private conversation data.
- AI generation remains disabled until provider configuration, rate limits, and abuse protections are ready.

## Environment

Required for member auth:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SITE_URL`

Required to enable generation:
- `AI_GATEWAY_API_KEY`
- `ORACLE_MODEL`
- `ORACLE_CHAT_ENABLED=true`

Integration secrets (server-only; configure only when the corresponding feature is implemented):
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_WEBHOOK_SECRET`
- `ORACLE_MONITOR_SECRET`
- Main-site event signing secret and approved gallery API credentials.

## Development

Run `npm install`, `npm run typecheck`, `npm run lint`, and `npm run build`.
