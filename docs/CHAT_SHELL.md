# Chat shell

The responsive chat shell is rendered by `AppShell` and `ChatView`. It includes
conversation navigation, message history, an adaptive composer, loading and
empty states, streaming feedback, attachment metadata previews, and light,
dark, and system themes. Enter sends a message; Shift+Enter inserts a line
break. The composer guards IME composition so Bengali input is not sent early.

On narrow screens, the conversation list opens as a modal drawer. The drawer
receives focus when it opens, keeps Tab navigation inside, closes with Escape,
and returns focus to its trigger when it closes. Desktop sidebar collapse is
independent of the mobile drawer. The root document language follows the
selected English or Bengali interface. Message text and Markdown can break long
unspaced strings; code blocks keep their own horizontal scrolling. Hind
Siliguri Bengali and Latin font subsets are self-hosted by `next/font`.
The message history is a named, keyboard-focusable region, and composer controls
wrap onto additional rows when the viewport is too narrow for a single toolbar.

Message and code copy controls expose success and failure through polite live
regions. Chat notices use alert semantics. Failed partial replies retain normal
text contrast, and the existing reduced-motion rule suppresses nonessential
animation. Automated UX checks measure subtle text and code metadata against
their theme backgrounds and require at least 4.5:1 contrast.

## Response source and privacy

The normal app uses its configured chat service at `/api/chat/stream`; the UI
does not supply a fallback mock answer. No third-party AI inference or agent
API was added. Conversations and messages now use the same-origin persistence
API and Supabase Postgres. Settings and memory remain browser-local. Attachment
previews and file metadata are held in browser memory for the current composer
session; the shell does not upload raw files. See `docs/CHAT_PERSISTENCE.md`
and `docs/THREAT_MODEL.md` for the wider application boundary.

## Verification

Run the existing automated checks from the repository root:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test:auth
npm.cmd run test:conversation-contract
npm.cmd run test:context
npm.cmd run test:tokenizer
npm.cmd run test:chat-shell
npm.cmd run test:ux-a11y
npm.cmd run test:phase1-ui-a11y
```

Browser review should cover the empty state, a conversation with messages,
loading and streaming states, composer Enter and Shift+Enter behavior, the
mobile drawer's Escape and Tab behavior, and light/dark themes at narrow and
wide viewport sizes. Include long Bengali, English, emoji, URL, and code text;
check Bengali glyph rendering with the selected font in both themes. The
development portal is expected at `localhost:3001`.

## Cost and resource record

This UI work adds no hosted AI calls, paid services, database writes, or file
uploads or dependencies. Runtime resources are the existing Next.js app and
browser memory for the active UI. No monetary or performance measurement was
collected.

## Known limits

- Browser verification requires the local Next.js development server and an
  authenticated session. In this run, Next.js failed to start its worker with
  `spawn EPERM`, so the desktop browser could not render the portal.
- Attachment upload is recorded in `docs/ATTACHMENT_PIPELINE.md`. This chat
  shell step itself did not add upload.
- Cross-device conversation synchronization is not part of this shell.
