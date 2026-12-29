# RIKE-AI

> Note: the "Phase 1" sections below are out of date. The app now has Supabase
> Auth, a live local Ollama chat route, an admin panel, and database migrations.
> Current docs: [Requirements](docs/REQUIREMENTS.md),
> [Architecture decisions](docs/adr/README.md),
> [Threat model](docs/THREAT_MODEL.md), and
> [Engineering foundations](docs/ENGINEERING_FOUNDATIONS.md),
> [Chat shell](docs/CHAT_SHELL.md), and
> [Chat persistence](docs/CHAT_PERSISTENCE.md),
> [Backend skeleton](docs/BACKEND_SKELETON.md),
> [Model adapter](docs/MODEL_ADAPTER.md),
> [Model feasibility](docs/MODEL_FEASIBILITY.md),
> [Conversation summaries](docs/CONVERSATION_SUMMARIES.md),
> [Phase 1 acceptance and Phase 2 readiness](docs/PHASE1_ACCEPTANCE.md),
> [Dataset governance](docs/DATASET_GOVERNANCE.md),
> [Bengali corpus assessment](docs/BENGALI_CORPUS_ASSESSMENT.md), and
> [Tokenizer research](docs/TOKENIZER_RESEARCH.md), and
> [Training data pipeline](docs/TRAINING_DATA_PIPELINE.md), and
> [Pretraining prototype](docs/PRETRAINING_PROTOTYPE.md), and
> [Distributed training](docs/DISTRIBUTED_TRAINING.md), and
> [SFT implementation](docs/SFT_IMPLEMENTATION.md), and
> [Preference data](docs/PREFERENCE_DATA.md).

Phase 6 multilingual conversation preparation is documented in
[docs/PHASE6_CONVERSATION_READINESS.md](docs/PHASE6_CONVERSATION_READINESS.md).
Chat web search setup and privacy behavior are documented in
[docs/WEB_SEARCH.md](docs/WEB_SEARCH.md).

RIKE-AI is an independent AI chat assistant for Bengali, English and mixed
conversations.

- Stack: Next.js 16 (App Router), TypeScript (strict), Tailwind CSS v4.
- AI: **Live replies** through `POST /api/chat/stream` from local Ollama only.
  Hosted AI providers must not be enabled.
- Conversations and messages: Supabase Postgres through the same-origin
  persistence API. Settings and memory remain in browser `localStorage`.
- Supabase: Auth and admin tables are used. See `docs/AUTH_SETUP.md` and
  `docs/SUPER_ADMIN.md`.
- Backend: Next.js Route Handlers. Model: local Ollama. See `docs/MODEL.md`.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Other scripts: `npm run build`, `npm run start`, `npm run lint`, `npm run typecheck`, `npm run format`, `npm run format:check`, `npm run verify`, `npm run check:schema`, `npm run test:backend`, `npm run test:adapter`, `npm run check:model-feasibility`, `npm run test:model-feasibility`, `npm run test:summary`, `npm run test:phase1-acceptance`, `npm run check:phase1-live`, `npm run check:dataset-governance`, `npm run test:dataset-governance`, `npm run check:bengali-corpus`, `npm run test:bengali-corpus`, `npm run check:tokenizer-research`, `npm run test:tokenizer-research`, `npm run check:training-pipeline`, `npm run test:training-pipeline`, `npm run check:pretrain-prototype`, `npm run test:pretrain-prototype`, `npm run check:distributed-training`, `npm run test:distributed-training`, `npm run check:sft-implementation`, `npm run test:sft-implementation`, `npm run check:preference-data`, `npm run test:preference-data`, `npm run test:phase1`, `npm run smoke`, `npm run test:auth`, `npm run test:conversation-contract`, `npm run test:conversation-persistence`, `npm run test:context`, `npm run test:chat-shell`, `npm run test:tokenizer`, `npx supabase test db`. See `docs/RELEASE_PIPELINE.md` for CI, staging, and rollback. See `docs/DATASET_GOVERNANCE.md` for source rights. See `docs/TOKENIZER_RESEARCH.md` for the tokenizer decision.

Conversation API v1 is specified at [docs/CONVERSATION_API_V1.md](docs/CONVERSATION_API_V1.md) with [OpenAPI schemas](docs/openapi/conversations-v1.json). The persistence subset is documented in [docs/CHAT_PERSISTENCE.md](docs/CHAT_PERSISTENCE.md).

### Environment

`.env.local` (already set for the linked Supabase project):

```
NEXT_PUBLIC_SUPABASE_URL=https://cykexsyrjenklgsxqare.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
# NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000   (Phase 2 backend, optional)
```

See `.env.example` for a template. `.env.local` is git-ignored.

### Supabase link status

- Linked project: **Rike AI**, ref `cykexsyrjenklgsxqare` (ap-southeast-1).
- `supabase/config.toml` points at the project ref.
- The publishable key was checked against the project: `GET /auth/v1/health`
  returned HTTP 200.
- The CLI link command (`supabase link`) also needs a personal access token,
  which was not available. The env file and client are ready either way.
- No tables were created in Phase 1.

## Features

1. **Sidebar** — new chat, conversations grouped by date (Today, Yesterday,
   Previous 7 days, Previous 30 days, Older), search by title and message
   text, inline rename, delete with inline confirm, collapse (desktop) and
   drawer (mobile), user menu at the bottom with theme switch and Settings.
2. **Chat** — user messages in soft bubbles, AI replies as plain Markdown
   (headings, lists, tables, links, inline code), code blocks with language
   label and Copy button, Open / Preview button for the side panel.
3. **Input** — auto-growing multiline box, Enter sends, Shift+Enter adds a
   new line, IME composition guard so Bengali input methods do not send while
   composing.
4. **Streaming** — live replies with a Stop button.
5. **Edit and regenerate** — edit a sent message, save, and a new reply is
   generated; Regenerate on any reply; Retry on failed replies.
6. **Attachments** — file picker and drag-and-drop, image previews, file
   chips with size, remove button, limits (6 files, 10 MB each). Signed-in
   uploads go to `/api/attachments`. The server stores private bytes and
   extracts text only for supported formats. See
   `docs/ATTACHMENT_PIPELINE.md`.
7. **Themes** — light, dark, system; no flash on load.
8. **Settings** — language (Auto / English / বাংলা), theme, your name, reply
   style (balanced / concise / detailed), memory list with add, delete one,
   delete all.
9. **States** — loading, empty greeting with suggestion chips, streaming
   indicator, error card with Retry, storage error banner.
10. **Persistence** — paginated, tenant-owned conversation and message
    history; revision-checked snapshots; retry-safe save and rollback on errors.

## Design

- Calm, minimal, reading-focused layout inspired by modern chat interfaces,
  built with RIKE-AI's own logo, voice-wave mark, jade accent and neutral
  palette (not Claude's or Anthropic's brands, fonts or colors).
- Fonts: Manrope (Latin), Hind Siliguri (Bengali), JetBrains Mono (code).
- Desktop: collapsible left sidebar + centered chat column + right side panel
  for code, Markdown documents and HTML preview (sandboxed iframe).
- Mobile: sidebar becomes a drawer; the side panel opens full screen.
- Keyboard: focus-visible outlines, aria labels, aria-pressed feedback
  buttons, Escape closes settings, side panel and menus.

## Folder structure

```
src/
  app/
    layout.tsx          Fonts, metadata, theme bootstrap script
    globals.css         Theme tokens, Tailwind theme, markdown + code styles
    page.tsx            Renders AppShell
  components/
    AppShell.tsx        Layout: desktop sidebar, mobile drawer, panel, settings
    Sidebar.tsx         New chat, search, grouped history, rename, delete, user menu
    ChatView.tsx        Header, empty state, message list, drag-and-drop, composer
    MessageItem.tsx     User bubble (edit), AI reply (actions, error, retry)
    Composer.tsx        Input, attachments, send / stop
    Markdown.tsx        Markdown + code blocks with copy / open in panel
    SidePanel.tsx       Code, document and HTML preview panel
    SettingsModal.tsx   Language, theme, preferences, memory
    Logo.tsx            RIKE-AI logo mark and wordmark
  lib/
    types.ts            Shared types, defaults, model name
    i18n.ts             English and Bengali UI strings
    utils.ts            cn, ids, dates, file helpers
    useRikeApp.ts       App state, streaming orchestration, persistence
    services/
      chat.ts           ChatService interface (send, stream, stop, regenerate)
      httpChat.ts       HttpChatService (live replies)
      storage.ts        StorageService interface
      localStore.ts     Local settings and memory
      httpStorage.ts    Conversation persistence API client
    supabase/
      client.ts         Supabase client from env (Phase 2)
docs/
  API.md                Backend API contract and Supabase schema draft
supabase/
  config.toml           Linked project ref
public/
  icon.svg              App icon
```

## Architecture

UI components never touch storage or reply generation directly. They use
`useRikeApp`, which talks to two interfaces:

- `ChatService` (`send`, `stream`, `stop`, `regenerate`) implemented by
  `HttpChatService`, which uses the local model route.
- `StorageService` implemented by `HttpStorageService` for conversations and
  its local adapter for settings and memory.

`docs/API.md` defines the HTTP + SSE model contract. Conversation history is
stored through the same-origin API described in `docs/CHAT_PERSISTENCE.md`.

## Testing

Manual checks done while building (desktop viewport in the app's Local
browser tab):

- Production build (`npm run build`) and TypeScript (`npx tsc --noEmit`).
- ESLint (`npm run lint`).
- Supabase project reachability with the publishable key.

See the final report for the browser checks that were run and for the items
that were not tested.

## Not done in Phase 1

- Real AI model and Python backend (see `docs/API.md`).
- Cross-device settings and memory synchronization.
- Live Supabase attachment table and private bucket. The Prompt 20 migration
  is present and was not applied to the live project.
- OCR, PDF text extraction, and a configured malware scanner.
- Message attachment previews remain UI-only. Raw files are never sent to
  Postgres.
- Browser end-to-end tests and a selected staging host. Phase 1 source and
  smoke tests are recorded in `docs/RELEASE_PIPELINE.md`.
- Editing AI replies (only user messages can be edited).
- Bengali numerals and full localization of demo reply bodies.
