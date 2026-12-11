# API v1

All `/api/v1` configuration and application endpoints return the standard envelope:

```json
{"code":0,"message":"ok","data":{},"request_id":"..."}
```

The API stores user-owned repositories, Issue plans, and workflow layout in PostgreSQL. SQL migrations run at service startup. Except local registration/login, OAuth callbacks, and liveness, `/api/v1` calls require the `codedispatch_session` cookie issued by local username/password login. State-changing `/api/v1` routes check same-origin request metadata. The public `/v1` and `/v1beta` LLM gateway endpoints instead use generated client API keys and return protocol-native JSON as documented below.

## Authentication and platform connections

The platform identity is a local CodeDispatch account. GitLab, GitHub, and Gitee OAuth are repository-access integrations and never create a platform login session.

- `POST /api/v1/auth/register` creates a local account and session.

```json
{"username":"alice","password":"correct-horse"}
```

- `POST /api/v1/auth/login` authenticates a local account and returns an HttpOnly `codedispatch_session` cookie.

```json
{"username":"alice","password":"correct-horse"}
```

- `POST /api/v1/auth/{gitlab|github|gitee}/start` requires a local session and returns an `authorization_url`; the browser follows that URL to provider consent.
- `GET /api/v1/auth/{gitlab|github|gitee}/callback` requires the same local session, links the provider identity, and redirects to the repository page with an automatic first-scan request.
- The OAuth start/callback routes never create a platform session. `DELETE /api/v1/auth/{gitlab|github|gitee}` disconnects the selected provider.
- `GET /api/v1/auth/me` returns the signed-in local user and linked provider identities.
- `POST /api/v1/auth/logout` signs out and requires a valid local session and same-origin request.

Usernames are case-insensitive, 3-32 ASCII letters/numbers/underscore/hyphen characters, and must start with a letter or number. Passwords are 8-72 bytes and stored only as bcrypt hashes. Each user may link at most one account per provider.

OAuth client credentials and the 32-byte `TOKEN_ENCRYPTION_KEY` are server environment settings. Generate the key from 32 random bytes, base64 encode it, and keep it stable across restarts. Linked provider tokens are AES-GCM encrypted before persistence and are never returned by the API. OAuth state is short-lived, single-use, provider-bound, local-user-bound, and tied to an HttpOnly browser cookie. All three provider callbacks must retain the same local session that initiated account linking. Set `GITLAB_BASE_URL` to the GitLab instance root URL used for API/OAuth endpoints. Set `BACKEND_PUBLIC_URL` to the externally reachable backend origin, then register these callbacks in the matching OAuth apps:

- GitLab `GITLAB_OAUTH_CLIENT_ID` / `GITLAB_OAUTH_CLIENT_SECRET`: `${BACKEND_PUBLIC_URL}/api/v1/auth/gitlab/callback`
- GitHub `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`: `${BACKEND_PUBLIC_URL}/api/v1/auth/github/callback`
- Gitee `GITEE_CLIENT_ID` / `GITEE_CLIENT_SECRET`: `${BACKEND_PUBLIC_URL}/api/v1/auth/gitee/callback`

Set `FRONTEND_URL` to the UI origin separately. For local development, use backend `http://localhost:8080` and frontend `http://localhost:5173`.

The current MVP does not migrate legacy GitLab-OAuth users to local accounts. Existing OAuth-created rows remain unloginable until a future explicit migration feature is implemented. The legacy `LEGACY_DATA_OWNER_GITLAB_USER_ID` setting remains only for compatibility with older data ownership; it does not provide platform authentication.

## Inbox

`GET /api/v1/inbox` returns user-scoped `pending_plan_approval` and `ready_for_review` counts.

## Issue plans

`GET /api/v1/issues?provider=github&status=DRAFT&limit=50&offset=0`

Optional `provider=gitlab|github|gitee` filters Issue sources before pagination.

`status` is optional and accepts `DRAFT`, `PENDING_APPROVAL`, `RUNNING`, `PARTIAL_MERGED`, `COMPLETED`, or `CANCELLED`. `limit` defaults to 50 and is limited to 1–100. `offset` defaults to 0. The response contains `items`, `limit`, and `offset`; every item includes source `provider`, project path, provider project ID, and imported Issue metadata.

Issue data contains two independent states:

- `state` is the source-of-truth Issue state read from GitLab, GitHub, or Gitee.
- `status` is the CodeDispatch plan status and is never changed automatically by source-state synchronization.

Imported Issues also expose `state_reason`, `source_updated_at`, and `source_synced_at`. Stale source data is refreshed when the Issues page or an Issue detail page is opened, and the backend polls non-final imported Issues approximately every 10 minutes. Source-state changes are informational only.

`POST /api/v1/issues/refresh-state?limit=50` refreshes stale source states for the signed-in user's non-final plans and returns `checked`, `updated`, and `failed` counts. Individual provider failures do not roll back successful updates.

`POST /api/v1/issues/{issueId}/refresh-state` refreshes one owned Issue from its provider and returns the updated plan. Provider authorization and availability errors follow the normal API error mapping.

Imported Issue payloads include `labels` as an array of platform label names. Labels are snapshotted during import, source-state refresh, and explicit label updates.

`GET /api/v1/issues/{issueId}/labels`

Returns the current Issue labels and the repository's existing label catalog:

```json
{
  "selected": ["bug"],
  "available": [
    {"name":"bug","color":"#ff0000","description":"Defect"},
    {"name":"frontend","color":"#00ff00","description":"Frontend work"}
  ]
}
```

`PUT /api/v1/issues/{issueId}/labels`

```json
{"labels":["frontend"]}
```

Replaces the complete label set on the source Issue. An empty array removes all labels. Requested labels must already exist in the repository catalog; up to 100 unique non-empty names are accepted. The response is the updated Issue plan with its refreshed `labels` snapshot.

GitLab label writes require the OAuth `api` scope. Connections created before the scope upgrade must be reauthorized; insufficient write permission returns `401` with a reconnect message.

`GET /api/v1/issues/{issueId}` accepts the plan UUID. Use the returned plan ID for detail and draft-save calls so identical Issue numbers or project paths on different providers cannot be confused. Lookups are restricted to the signed-in user's plans.

`POST /api/v1/issues/import`

```json
{"provider":"github","project_path":"team/issues","iid":101}
```

The provider must be connected to the signed-in local user, and the source project must first be registered with `issue` in its `purposes`. The service fetches the Issue from the selected provider and creates a user-owned `DRAFT` plan. Repeating an import is idempotent.

The repositories UI scans Issues first and then imports selected numbers in one request:

`POST /api/v1/repos/{repoId}/issues/import`

```json
{"issue_iids":[101,102]}
```

The repository must belong to the signed-in user and include the `issue` purpose. Up to 100 unique positive Issue numbers are accepted. The backend fetches each selected Issue from its provider, creates or reuses the corresponding `DRAFT` plans, and returns `items`, `created`, and `updated`. Repeating the request is idempotent.

`PUT /api/v1/issues/{issueId}/plan` saves the draft subtask layout for an editable (`DRAFT` or `PENDING_APPROVAL`) plan. It never dispatches an Agent or Runner job.

```json
{
  "expected_revision": 0,
  "subtasks": [
    {"id":"existing-subtask-id","title":"Update shared component","prompt":"...","repository_id":"business-repository-id","execution_wave":1,"sort_order":0},
    {"title":"Upgrade application usage","prompt":"...","repository_id":"another-repository-id","execution_wave":2,"sort_order":0}
  ]
}
```

Omit `id` for a new subtask. The array replaces the whole layout. Waves must be contiguous from 1; task ordering within a wave must be unique and contiguous from 0. The backend validates and saves the layout atomically, rejects stale revisions with 409, and does not dispatch tasks.

## Repositories

`GET /api/v1/repos` returns `{ "items": [...] }` for the signed-in user. Repositories expose canonical multi-purpose `purposes` with allowed values `issue` and `business`; at least one is always present. The legacy `kind` field remains for compatibility and is `business` when that purpose is present, otherwise `issue`.

`GET /api/v1/repos/{repoId}` returns one owned repository for the repository detail page.

`GET /api/v1/repos/{repoId}/issues?page=1&per_page=20`

Reads open Issues live from the repository provider, newest update first. `per_page` defaults to 20 and is limited to 1–100. The repository must include the `issue` purpose. Every item includes `number`, `title`, `state`, `author`, `web_url`, `updated_at`, and `imported`; the page includes `page`, `per_page`, and `has_more`.

`GET /api/v1/repos/{repoId}/pulls?page=1&per_page=20`

Reads open PR/MR records live from the repository provider. GitLab Merge Requests, GitHub Pull Requests, and Gitee Pull Requests are normalized to the same `number`, `title`, `state`, `author`, `web_url`, `updated_at` shape. PR/MR data is read-only and is not cached in PostgreSQL.

Repository-scoped provider reads use the same GitHub token refresh/retry behavior described below. Closed Issues and PR/MRs, CI, comments, reviews, and mergeability are not returned by this MVP.

`GET /api/v1/repos/candidates?provider=gitlab`

Scans every project accessible to the signed-in user's OAuth account, using provider pagination. The response identifies already registered repositories and returns their current purposes:

```json
{
  "items": [
    {
      "provider": "gitlab",
      "provider_project_id": "123",
      "project_path": "team/web-app",
      "name": "web-app",
      "web_url": "https://gitlab.example/team/web-app",
      "clone_url": "https://gitlab.example/team/web-app.git",
      "default_branch": "main",
      "description": "Customer portal",
      "registered": false,
      "purposes": ["issue", "business"]
    }
  ]
}
```

Unregistered candidates default to both purposes. `provider` is required and must be configured and connected.

GitHub OAuth access tokens are refreshed automatically when they are within one minute of expiry or when GitHub returns `401 Unauthorized`. The backend uses the encrypted refresh token, persists any rotated token pair, and retries the provider request once. If refreshing also fails, protected provider endpoints return `401` with a message asking the user to reconnect the provider account; a temporary provider outage remains `502`.

`POST /api/v1/repos/batch`

```json
{
  "provider": "gitlab",
  "repositories": [
    {"project_path": "team/web-app", "purposes": ["issue", "business"]}
  ]
}
```

The backend rescans the provider, verifies every selected path is accessible, and upserts all repositories in one transaction. Existing user/provider/path registrations are updated instead of duplicated. The response returns saved `items`, `created`, and `updated` counts. Invalid purposes or inaccessible paths reject the whole request without partial writes.

`POST /api/v1/repos` remains available for compatibility:

```json
{"provider":"gitlab","kind":"business","purposes":["issue","business"],"project_path":"team/web-app","description":"Customer portal","tech_stack":["React","TypeScript"],"agent_image":"node:22"}
```

`kind` is still required for this compatibility endpoint; optional `purposes` takes precedence. When omitted, the purpose is derived from `kind`. `description`, `tech_stack`, and `agent_image` are optional. Repeated scans do not delete repositories that are no longer visible to the current OAuth account.

## LLM gateway configuration

All `/api/v1/llm/*` configuration calls require the local session cookie and same-origin write checks. Upstream API keys are AES-GCM encrypted at rest and are never returned in plaintext.

- `GET /api/v1/llm/connections` returns `{items:[...]}` with each connection's `id`, `name`, `protocol`, `base_url`, `has_api_key`, masked `api_key_hint`, and `available_models`.
- `POST /api/v1/llm/connections` creates a connection; `PUT /api/v1/llm/connections/{connectionId}` updates one. `protocol` is `openai`, `anthropic`, or `gemini`. Leaving `api_key` empty preserves the stored key; `clear_api_key:true` removes it.
- `DELETE /api/v1/llm/connections/{connectionId}` deletes one owned connection.
- `POST /api/v1/llm/test` probes the selected protocol's model-list endpoint. The body accepts `protocol`, `base_url`, and `api_key`; when the key is omitted, a saved matching connection or the legacy OpenAI configuration is used.
- `GET /api/v1/llm/client-keys`, `POST /api/v1/llm/client-keys`, and `DELETE /api/v1/llm/client-keys/{keyId}` list, generate, and revoke gateway client keys. The plaintext key is returned only once from the create call; only its SHA-256 hash is persisted.

The existing `GET/PUT /api/v1/llm/config` scene-routing endpoint remains available for compatibility.

## Public multi-protocol LLM gateway

Public gateway calls are authenticated with a generated client key and do not use the browser session or CSRF middleware. The same key may be supplied through the header native to the selected entry point: `Authorization: Bearer <key>`, `x-api-key: <key>`, or `x-goog-api-key: <key>`.

- OpenAI: `GET /v1/models`, `POST /v1/chat/completions`
- Anthropic: `GET /v1/models` (when `x-api-key` is present), `POST /v1/messages`
- Gemini: `GET /v1beta/models`, `POST /v1beta/models/{model}:generateContent`

Any entry point can route to any configured OpenAI, Anthropic, or Gemini upstream connection. The normalized MVP supports system/user/assistant text messages, `temperature`, and maximum output tokens only. These features return a native 400 error instead of being silently dropped: streaming/SSE, tools or function calling, image or other non-text parts, embeddings, and structured-output extensions.

Model routing first matches the requested model against each connection's `available_models`. A model present in exactly one connection selects that connection; a user with only one connection may use any model name; an ambiguous or unknown model in a multi-connection account returns `model_ambiguous` or `model_not_routed`.

OpenAI example:

```bash
curl http://localhost:8080/v1/chat/completions \
  -H 'Authorization: Bearer cdgw_...' \
  -H 'Content-Type: application/json' \
  -d '{"model":"gpt-4.1","messages":[{"role":"user","content":"hello"}]}'
```

Anthropic example:

```bash
curl http://localhost:8080/v1/messages \
  -H 'x-api-key: cdgw_...' \
  -H 'anthropic-version: 2023-06-01' \
  -H 'Content-Type: application/json' \
  -d '{"model":"claude-sonnet-4","max_tokens":256,"messages":[{"role":"user","content":"hello"}]}'
```

Gemini example:

```bash
curl 'http://localhost:8080/v1beta/models/gemini-2.5-pro:generateContent' \
  -H 'x-goog-api-key: cdgw_...' \
  -H 'Content-Type: application/json' \
  -d '{"contents":[{"role":"user","parts":[{"text":"hello"}]}]}'
```

Public gateway responses and errors use the native OpenAI, Anthropic, or Gemini JSON shape rather than the common `/api/v1` envelope.

## Runs

`GET /api/v1/runs` returns user-scoped `running`, `queued`, `concurrency_cap`, and up to 100 recent `active_runs`.

## Settings

`GET /api/v1/settings` returns global provider configuration readiness and the signed-in user's linked provider status, plus non-secret LLM/model URLs and global execution policy values. Tokens, API keys, webhook secrets, and database credentials are never included.

## Errors

Invalid inputs return HTTP 400, inaccessible or missing resources return 404, duplicate repository registration returns 409, unauthenticated requests return 401, and unavailable provider/database services return 502 or 500 respectively. Errors use the common envelope with a non-zero `code` and a localized `message`.

PR/MR creation, CI/Webhook synchronization, comments, reviews, and merge operations are not implemented by this API version. Repository detail only reads open Issue and PR/MR metadata.
