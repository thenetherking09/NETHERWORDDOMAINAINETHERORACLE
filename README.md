# NetherOracle

Standalone creative intelligence workspace for Netherworld Domain.

## Phase 1
- Next.js App Router + TypeScript.
- Streaming chat UI using AI SDK 6.
- Provider/model selection through Vercel AI Gateway.
- Creative system prompt with canon-aware instructions.

## Phase 2
- Supabase Auth with cookie-backed SSR sessions.
- Email/password sign-in and account registration.
- Protected private workspace and sign-out.
- Private conversations and messages with row-level security.
- Each chat is scoped to its authenticated owner.

## Setup
1. Create a dedicated Supabase project for NetherOracle. Do not reuse the main Netherworld Domain production project.
2. Apply `database/migrations/20261229130000_phase2_auth_conversations.sql` to that dedicated project.
3. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the project Connect dialog.
4. Set the Auth site URL to the deployed Oracle URL and add `/auth/callback` to the allowed redirect URLs.
5. Set `NEXT_PUBLIC_SITE_URL` to the Oracle origin.
6. Set `AI_GATEWAY_API_KEY`, `ORACLE_MODEL` and `ORACLE_CHAT_ENABLED=true` only after rate limiting and abuse protection are enabled.
7. Run `npm install`, `npm run typecheck`, `npm run lint`, and `npm run build`.

## Security
- Supabase service-role keys are not used in this app.
- Never put secrets in `NEXT_PUBLIC_*` variables.
- All user data tables have RLS and owner checks.
- AI endpoints require a verified Supabase user.
- Keep AI generation disabled until deployment configuration and rate limits are in place.

## Roadmap
1. App and streaming foundation.
2. Authentication and persistent conversations.
3. Story workspace: projects, bibles, characters, chapters, timelines and relationships.
4. Canon-aware retrieval and revision history.
5. Image/video provider adapters and media workflow.
6. Main-site integration and deployment hardening.
7. Self-hosted inference last.
