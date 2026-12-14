# HADES

HADES turns a learner's goal, current skills, and study time into a versioned learning plan. This project uses the supplied React frontend. The earlier Pathfinder prototype in the workspace root is separate from HADES.

## Run locally

Use Node.js 24 or newer. From the project root:

```powershell
npm ci
npm --prefix frontend ci
npm run dev
```

In a second terminal:

```powershell
npm --prefix frontend run dev
```

Open http://localhost:3000. Sign up, choose **Full Stack Developer** or **Frontend Developer**, and generate a plan. Open a topic for learning links, use the resource and topic controls to record progress, and try the Coach. Embedded PostgreSQL persists across restarts in `.hades-data`.

Copy `.env.example` to `.env`. For local AI use `HADES_MODEL_PROVIDER=ollama`, `OLLAMA_URL=http://127.0.0.1:11434` and `OLLAMA_MODEL=qwen3:4b-instruct`; Ollama must be running with that model installed. Local mode requires no OpenAI key. Custom local schedules currently support 1–24 weeks; authored templates support 1–104 weeks. `OPENAI_API_KEY` is an optional alternative provider. Without a configured model, authored templates and a contextual Coach fallback work locally. `YOUTUBE_API_KEY` enables live search for videos and playlists. Keep keys in the backend environment. The browser uses the same-origin `/api/v1` API.

Coach streams partial text and saves a conversation only after a complete answer. Python snippets are syntax-checked without execution; this does not guarantee factual or numerical accuracy. Existing courses can be resumed from the **Your courses** selector in Learning Path; each course keeps its own topic progress and conversation. Saved resource metadata is retained separately from the provider cache.

## Services and failure behavior

| Service | Default port | Responsibility |
| --- | --- | --- |
| Core | 4100 | Authentication, goals, plan versions, the PostgreSQL job queue, progress, history, and scoped Coach conversations. |
| Catalog | 4101 | HADES-authored templates, curated resources, topic-level YouTube search, and expiring cached metadata. |
| Agent | 4102 | Template personalization, original plan generation, recalculation, and scoped Coach replies. |

`HADES_SERVICE=core`, `catalog`, or `agent` runs an individual process. Use the same `INTERNAL_TOKEN` in each process. A single `npm run dev` starts all three listeners for local development. For PostgreSQL servers, provision Core and Catalog databases (or schemas with separate database roles) and set their connection strings. Configure the production reverse proxy to serve the React build and forward `/api` to Core over the same HTTPS origin, with `SECURE_COOKIES=true`. The default listeners bind to loopback.

The Core API publishes a new version only after validating the graph and confirming the planning input is current. A failed generation leaves the previous goal and plan available. Course completion and topic completion are separate manual actions. Bookmarks and course progress persist even when provider metadata expires. The Coach reads the active goal, selected topic, and recent conversation and only links resources resolved by the Catalog. HADES uses roadmap.sh as an external reference link. The templates are authored for HADES.

## Verify

```powershell
npm test
npm run build
```

The service tests use isolated embedded databases and do not require external credentials. A live provider check requires the corresponding API key. See [the API contract](API.md) for browser and service handoffs.
