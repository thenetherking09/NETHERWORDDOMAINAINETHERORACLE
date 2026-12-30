# NetherOracle product specification

## Product principle

NetherOracle is an open-ended creative engine with an operations assistant and a curated media storefront. The primary interaction is a large, natural-language writing surface. Users can start with a premise, fragment, rough instruction, image of an idea, scene, or draft and ask the Oracle to imagine, continue, expand, rewrite, critique, or finish it. No project, bible, character, chapter, or timeline setup is required.

The experience should be comparable in ease to Gemini's story-generation flow, while retaining NetherOracle's own voice, controls, publication workflow, and integrations. Do not copy Gemini branding or imply the products are affiliated.

## Product areas

### A. Oracle Writer

**Default experience**
- Open directly to a clean creative prompt surface, not a dashboard or sign-in wall.
- Support a single prompt, a rough idea, a pasted passage, or a scene.
- Provide natural follow-up conversation and continuation.
- Support long-form outputs, scene writing, dialogue, alternate versions, brainstorming, plot twists, character voice, tone and POV changes, expansion, compression, editing and critique.
- Let the user ask for an entire story without first defining a project.
- Preserve conversational context; allow regenerate, stop, edit-and-resend, copy, export and continue.
- Keep optional controls out of the way: genre, tone, POV, length, intensity, audience, and creative freedom.
- Make reasonable creative choices rather than interrogating the user. Ask only when a missing fact blocks the request.
- Respect the user's canon. Retired lore must never silently return.
- Clearly indicate when AI is unavailable; never fake a generated response.

**Optional advanced workspace**
- Story projects, novel bibles, characters, chapters/scenes, relationships, timelines and revision snapshots may be added as optional tools.
- Story Studio appears as a collapsible sidebar section containing Projects, Novel Bible, Characters, Chapters & Scenes, Relationships, Timeline and Revisions.
- These tools are opt-in and never interrupt the default writing flow.
- Optional structure must not gate the core writing flow.

**Model/provider layer**
- Provider/model configurable by environment.
- Keep the AI provider behind a server-side adapter.
- Add streaming, cancellation, safe output handling, per-user/IP rate limits, request-size limits, usage accounting and abuse monitoring before enabling production generation.
- Do not expose provider keys to the browser.
- Do not claim limitless model access: provider context, output, policy and usage limits still apply.

### B. Oracle Assistant — 24/7 operations

**Channels**
- Telegram bot for alerts and approved assistant commands.
- Main-site signed event webhook for activity and important system events.
- Oracle operations console for status, event history, command approvals and activity log.

**Monitoring**
- Ingest explicit events from the main website (deployment, auth/security events, moderation queue, purchase events, service health and application errors).
- Use scheduled checks and durable event infrastructure, not an in-memory process or an open browser tab.
- Store event source, type, severity, timestamp, correlation ID, sanitized summary and delivery state.
- Deduplicate repeated alerts and support quiet hours / severity thresholds.
- Do not scrape private member data or collect more than required.

**Telegram**
- Verify Telegram webhook secret and validate update payloads.
- Bind Telegram identities only to separately authenticated operations administrators through an explicit, expiring linking flow.
- Read-only status and alert acknowledgement can be low risk.
- Sensitive actions (publish/unpublish, role changes, account actions, deployments, refunds, data deletion) require explicit role checks and, where configured, a second confirmation in the Oracle console.
- Never accept arbitrary shell, SQL, or unrestricted URL commands from chat.
- Log requester, authorization decision, command, target, result, and timestamp.
- Store bot token and webhook secrets only as server-side environment variables.

### C. Public Story Library

- Visitors can submit stories without creating a member account; submission endpoints must use abuse controls, rate limits and moderation queues.
- Do not promise private cloud drafts without an authenticated identity. Unpublished submissions are accessible only to authorized moderators and the submitting browser receives a one-time receipt/reference.
- Publication requires an explicit moderator/admin decision.
- Public pages show approved, published content only.
- Support categories, tags, search, author display name, content notices, cover art, featured stories, report flow, takedown and revision history.
- Store published story source in GitHub where practical; store metadata, moderation state and repository path/revision in the database.
- GitHub publication writes must be server-side and permission-controlled. Never put a GitHub token in client code.
- Avoid storing sensitive private drafts in a public repository.

### D. Video showcase and purchases

- Read selected preview images/video from an allowlisted main-site Gallery feed/API.
- Keep the main website as the source of truth for original media.
- Store only metadata, references, preview URLs and entitlement/purchase records in Oracle where possible.
- Do not mirror all media or move it to Supabase Storage by default.
- Public storefront can show approved previews, descriptions, pricing and availability.
- Purchase/entitlement checks happen on the server. Hiding a button or URL in the UI is not access control.
- Paid originals must be served through the main site's existing protected delivery path or a short-lived signed URL.
- Payment provider integration, webhook signature verification, refunds and tax handling must be explicitly configured before real purchases are enabled.

## Access model

- No public/member account system, sign-in wall, member dashboard, or account-based conversation library.
- The writing surface is directly accessible. Browser-local session continuity may be offered without creating an account; it must be clearly described as local to that browser.
- Story Studio tools are optional sidebar utilities. Saving structured projects across devices is not promised unless a future explicit storage/access model is approved.
- Separate administrator authentication is retained only for moderation, operations and other privileged controls. It is not a member account system.
- Roles: moderator, operations, administrator, owner. Permissions are explicit and least-privilege.
- Telegram is a channel, not an authority bypass: the same server-side role and approval rules apply.
- Every privileged operation is auditable.

## Suggested navigation

- Write (primary)
- Story Studio (sidebar group: Projects, Novel Bible, Characters, Chapters & Scenes, Relationships, Timeline, Revisions)
- Story Library
- Video Showcase
- Operations (administrator authentication required)

## Delivery sequence

1. Creative-first shell and open writing UX; remove the Studio dashboard as the default entry.
2. Secure provider gateway, rate limiting, usage controls and browser-local session continuity; remove member sign-in and private account workspace.
3. Story Library submission, moderation, GitHub publication adapter and public reading pages.
4. Main-site Gallery feed and preview storefront; entitlement/purchase integration.
5. Signed main-site monitoring events, event console and Telegram bot linking/alerts.
6. Approval workflows, role management, audit review, hardening and production verification.

## Acceptance criteria

- A first-time visitor can understand and start the writing flow without filling project forms.
- Optional modules never block story generation.
- AI-disabled state is honest and helpful.
- Unpublished submissions are never publicly readable; only authorized moderators can access them.
- Unapproved stories never appear in the public Library.
- Telegram cannot execute privileged actions without server-side authorization and audit logging.
- Monitoring continues without a browser tab being open.
- Gallery previews come from an allowlisted main-site source; paid originals are not exposed by public preview URLs.
- No provider, Telegram, GitHub or payment secrets are committed to Git.
