# NetherOracle

NetherOracle is the standalone creative intelligence workspace for Netherworld Domain.

## Current foundation

- Next.js App Router + TypeScript.
- Streaming chat UI using AI SDK 6.
- Provider/model selection through Vercel AI Gateway.
- A dedicated creative system prompt that distinguishes established canon from suggestions.
- Server-side request validation and configurable output limits.
- AI requests are disabled by default until an authenticated access layer is implemented.

## Local setup

1. Install Node.js 22 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Set `AI_GATEWAY_API_KEY` and `ORACLE_MODEL` using the current model ID available in your AI Gateway account.
5. Keep `ORACLE_CHAT_ENABLED=false` until the authentication and abuse-protection phase is complete.
6. Run `npm run dev`.

## Environment

- `AI_GATEWAY_API_KEY`: server-only AI Gateway credential.
- `ORACLE_MODEL`: provider/model identifier configured by the project owner.
- `ORACLE_CHAT_ENABLED`: explicit server-side switch. Do not enable on a public deployment before authentication and rate limiting are active.

## Roadmap

1. Application and streaming chat foundation.
2. Authentication, member roles, secure conversation persistence and rate limits.
3. Story workspace: projects, bibles, characters, chapters, timelines and relationships.
4. Canon-aware retrieval and revision history.
5. Image/video generation provider adapters and media workflow.
6. Main-site integration and deployment hardening.
7. Self-hosted inference last, after the provider-based system is stable.

No model API key, database credential or other secret belongs in Git.
