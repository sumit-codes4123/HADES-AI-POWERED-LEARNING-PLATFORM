# HADES API

Public routes are under `/api/v1`. Sign-up and sign-in set an HTTP-only session cookie and return the workspace. Authenticated responses use the identity from that cookie. Errors use `{ "error": { "message": "..." } }`.

| Method and path | Input and result |
| --- | --- |
| `POST /auth/sign-up`, `POST /auth/sign-in` | Email and password, plus name for sign-up. Returns the workspace. |
| `POST /auth/sign-out` | Revokes the session and clears the cookie. |
| `GET /workspace` | Learner profile, active goal and plan, node progress, activity, study summary, latest job, and adaptation banner. |
| `PATCH /profile` | Editable profile and learning preferences. Returns the workspace. |
| `POST /onboarding` | `{ profile, goal: { title, targetRole, timeframeWeeks } }`. Queues a new active plan and returns `202 { job }`. |
| `POST /recalculate` | `{ feedback? }`. Queues a new version of the current plan and returns `202 { job }`. |
| `GET /jobs/:id` | `{ job: { id, status, error? } }`. States are queued, running, succeeded, and failed. Reload the workspace after success. |
| `PATCH /nodes/:id` | `{ planId, status }`. Accepts pending, learning, done, and skip. Returns the workspace. A stale version or unmet prerequisite yields 409. |
| `GET /nodes/:id/resources`, `GET /resources` | `{ resources, status }`. The first retrieves topic recommendations; the second is the curated and learner-tracked catalog. |
| `PATCH /resource-progress/:id` | `{ progress?, isSaved? }`. Progress is an integer 0–100. Returns both fields. |
| `POST /study-sessions` | `{ minutes }`. Returns the updated workspace. Streaks count days with a logged session, in UTC. |
| `GET /chat`, `POST /chat` | Read recent messages or send `{ message, nodeId? }`. Returns `{ messages }`. |
| `GET /goals`, `POST /goals/:id/activate` | List owned learning goals or resume one. Switching preserves its progress and conversation; blocked during roadmap generation. |
| `POST /chat/stream` | Same authenticated input. NDJSON `{type:"text",content}` snapshots, then `{type:"done",messages}` after persistence. An error frame marks an incomplete reply; disconnect cancels generation. Partial replies are not saved. |
| `PATCH /adaptation/dismiss` | Dismisses the notice for the current plan version. |
| `GET /history` | Profile, learning plan versions, topic and resource progress, study sessions, and chat history. |

The workspace plan uses a stable node ID per goal. Each phase contains topics with `id`, `title`, `summary`, `minutes`, `prerequisites`, `optional`, and `kind`. The same graph drives the dashboard, the roadmap tree, and progress views. Course IDs belong to the Catalog and are independent of node IDs.

Core calls Catalog's internal `GET /template`, `GET /resources`, and `GET /resource` using a service token. The worker passes the goal, learning preferences, approved template or previous version, and progress snapshot to Agent's internal `POST /plan`. Coach calls go to `POST /coach` with scoped context. Neither internal service accepts browser sessions.
