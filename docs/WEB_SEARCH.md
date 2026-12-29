# RIKE-AI web search

The chat route can send the latest user question to a loopback SearXNG
instance, add returned snippets as untrusted context for the local Ollama
model, and append the result links to the assistant reply. No hosted AI model
or AI inference API is used.

## Start the local search service

This repository includes `docker-compose.web-search.yml` and
`searxng/settings.yml`. The configuration binds SearXNG to `127.0.0.1:8080`
and enables its JSON response format for this local integration.

In PowerShell, generate the local-only SearXNG secret and start the service:

```powershell
$bytes = [byte[]]::new(32)
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
"SEARXNG_SECRET=$([Convert]::ToHexString($bytes))" | Set-Content -NoNewline .env.web-search
docker compose --env-file .env.web-search -f docker-compose.web-search.yml up -d
```

`.env.web-search` is ignored by Git. The container image is pulled from the
official SearXNG image registry the first time. No search API key or paid AI
service is required. SearXNG sends the query to its configured search engines;
those engines may receive the query. See the [SearXNG Search API
documentation](https://docs.searxng.org/dev/search_api.html) and
[container installation guide](https://docs.searxng.org/admin/installation-docker.html).

Set `SEARXNG_BASE_URL=http://127.0.0.1:8080` in the app's server environment.
That is the default, so the line is only needed when using a different local
port. Restart `npm run dev` after changing server environment variables.

## Chat behavior and privacy

- Web search is on by default in the composer and can be switched off for any
  message.
- Only the latest user text is sent to SearXNG. Conversation history, memory,
  attachment text, and image content are not sent to the search service.
- If a message includes an attachment or image, search is skipped for that
  message.
- Search snippets are treated as untrusted. The local model is told to ignore
  instructions inside snippets and to answer in the requested language.
- Successful results are appended under `Sources` or `সূত্র` as clickable
  links. The model is asked to cite source numbers in its answer.
- If the local search service is unavailable or returns no usable results, the
  reply says it was not checked against the web. It does not pretend the
  search succeeded.
- Search can be current only when the local SearXNG service and at least one
  of its search engines are reachable. RIKE-AI does not claim Google results
  if the configured engine did not return them.

## Verification

`npm run test:web-search` uses stub responses only; it makes no external
requests. `npm run test:adapter` and `npm run test:context` cover the existing
local-model and prompt paths. A live check is:

```powershell
Invoke-WebRequest "http://127.0.0.1:8080/search?q=বাংলাদেশ&format=json"
```

The JSON response must include a `results` array. The API returns 403 if JSON
format is not enabled in the SearXNG `search.formats` setting.
