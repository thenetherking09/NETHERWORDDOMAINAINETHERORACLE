# NetherOracle

NetherOracle is the creative assistant and operations companion for Netherworld Domain. Its primary experience is open-ended story generation: start with a premise, a rough idea, a scene, a draft or a simple instruction and let the Oracle develop it. No project setup is required.

## Product direction

- **Oracle Writer:** Gemini-style ease for brainstorming, story generation, continuation, expansion, rewriting, scene writing and long-form creative work. Optional projects, bibles, characters, chapters, relationships, timelines and revision snapshots live under the **Story Studio** sidebar and never gate writing.
- **Oracle Assistant:** Telegram bot, signed main-site activity events, continuous monitoring, alerts, permission-controlled actions and an auditable activity log.
- **Public Story Library:** account-free visitor submissions, moderator approval, public discovery and GitHub-backed published story source where practical.
- **Video Showcase:** selected preview images/videos sourced from the main site's Gallery. Keep original media in the main repository where practical; do not duplicate everything into Oracle or Supabase Storage. Paid original delivery must remain protected server-side.

## Product specification

See [docs/oracle-product-spec.md](docs/oracle-product-spec.md) for interaction principles, access rules, security boundaries, delivery sequence and acceptance criteria.

## Current foundation

- Next.js App Router and TypeScript.
- AI SDK streaming chat through Vercel AI Gateway.
- Dedicated Supabase project for Oracle product data and moderation/operations metadata.
- No public/member sign-in or account-based private conversation workspace; separate administrator authentication is reserved for privileged controls.
- AI generation remains disabled until provider configuration, rate limits and abuse protections are ready.

## Environment

Required for database-backed product features:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SITE_URL`

Administrator authentication is separate from public/member access.

Required to enable generation:
- `AI_GATEWAY_API_KEY`
- `ORACLE_MODEL`
- `ORACLE_CHAT_ENABLED=true`

Server-only integration secrets (configure only when the corresponding feature is implemented):
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_WEBHOOK_SECRET`
- `ORACLE_MONITOR_SECRET`
- Main-site event signing secret and approved Gallery integration credentials.
- GitHub publication credentials and payment provider webhook secrets, when those integrations are selected.

## Development

Run `npm install`, `npm run typecheck`, `npm run lint`, and `npm run build`.

## Database

The initial auth/conversation migration is in `database/migrations/20261229130000_phase2_auth_conversations.sql`. The product foundation migration is `database/migrations/20261230110000_oracle_library_operations_showcase.sql`. Apply migrations only to the dedicated NetherOracle Supabase project, never the main-site project.
