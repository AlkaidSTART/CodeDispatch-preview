# 多平台连接、导入与仓库登记 (MVP)

- **Status**: In Progress
- **Created**: 2026-12-10

## 1. Goal & MVP Scope
- **Goal**: 在保留 GitLab OAuth 登录身份的前提下，支持三平台连接、跨平台 Issue 导入、仓库登记与不派发的拆分草案保存，同时让 PRD 和 UI 如实呈现本阶段能力。
- **In Scope**:
  - 实现 GitLab OAuth 登录与用户会话；GitHub/Gitee OAuth 账号连接及用户隔离。
  - 对 OAuth state 做校验，会话使用 HttpOnly Cookie，外部访问令牌加密后存入 PostgreSQL。
  - 通过三平台 API 验证并读取可访问的 Issue/仓库；Issue 来源与目标仓库可跨平台选择。
  - 将仓库和导入 Issue 的来源平台、平台对象 ID 与用户归属持久化；提供连接状态、平台仓库登记和 Issue 导入 API。
  - 更新 PRD、登录页、系统设置、任务导入和仓库视图，区分本阶段已支持与后续 PR/MR、CI、评论、合并能力。
  - 保留 Issue 导入后的拆分草案编辑、波次/目标仓库配置与版本化保存；保存仅更新草案，不触发 Agent 或 Runner。
- **Out of Scope**:
  - GitHub/Gitee 用户登录；统一身份仍由 GitLab OAuth 提供。
  - 三平台 PR/MR 创建与审查、CI 状态/Webhook、评论回写、合并及自动关闭的真实执行（规划为后续 MVP）。
  - GitHub Enterprise、自定义 Gitee/GitLab 实例、组织级机器人/App 授权和自动发现 Webhook。

## 2. Technical Design
- **Affected modules / files**:
  - `backend/internal/config`, `backend/internal/model`, `backend/internal/repository`, `backend/internal/service`, `backend/internal/handler`, `backend/internal/middleware`, `backend/internal/router`, `backend/cmd/server/main.go`
  - `backend/internal/repository/migrations/002_multi_platform.sql`, `backend/.env.example`, `docker-compose.yml`
  - `web/src/pages/LoginPage.tsx`, `web/src/pages/IssuesPage.tsx`, `web/src/pages/ReposPage.tsx`, `web/src/pages/SettingsPage.tsx`, `web/src/components/layout/Sidebar.tsx`, frontend API/auth helpers and tests
  - `docs/prd.md`, `docs/api.md`
- **Key design decisions / contracts**:
  - Provider enum: `gitlab`, `github`, `gitee`; authenticated user identity is the GitLab provider user ID.
  - Keep provider-specific HTTP clients behind a common provider interface for OAuth exchange, current user, repository lookup, and Issue lookup. API responses normalize source provider, canonical repository path, provider object ID, state, title, body, and web URL.
  - Add DB migration for users, hashed server sessions, encrypted per-user provider credentials, provider-aware repositories and source Issue identity; preserve existing GitLab rows with a legacy-compatible migration path.
  - AES-GCM encrypt provider access/refresh tokens using a required deployment key; never return secrets in APIs. Validate OAuth state and bind third-party callbacks to the logged-in GitLab user.
  - Require `LEGACY_DATA_OWNER_GITLAB_USER_ID` before exposing old unowned GitLab rows; transfer ownership under a PostgreSQL advisory transaction lock.
  - Keep GitLab-only executor integration separate from source/target provider metadata; do not advertise PR/CI/merge support until follow-on stages implement it.
  - Keep `PUT /issues/:issueId/plan` as a draft-only, optimistic-revision save route; saving never dispatches a run.

## 3. Task Checklist
- [ ] Add provider-aware schema, secure token/session storage, and migrations.
- [ ] Implement GitLab OAuth login plus GitHub/Gitee OAuth account linking.
- [ ] Implement provider clients and authenticated APIs for integration status, repository registration, and Issue import.
- [ ] Update frontend login, settings, import and repository views for three providers and cross-platform routing.
- [ ] Update PRD/API docs and record future full-chain platform capabilities as deferred work.
- [ ] Write/update automated backend and frontend tests for OAuth state, token encryption, provider imports, invalid paths and UI states.
- [ ] Run backend formatting, vet, tests and build; run frontend lint, tests and build with zero errors.

## 4. Acceptance Criteria
- A user can sign in through GitLab OAuth; OAuth state validation rejects missing, replayed, expired, or tampered state.
- A signed-in GitLab user can connect GitHub/Gitee, and credentials are encrypted at rest and never exposed through API responses.
- Authenticated API calls list linked providers, register a repo from any supported provider, and import an Issue from any supported provider; source and target providers are independent.
- Provider-aware persistence avoids collisions between same-named repositories or issues on different providers and preserves existing GitLab records.
  - The imported Issue detail view supports editing/saving a provider-aware draft layout and clearly says saving does not dispatch an Agent.
- UI and PRD consistently show GitLab/GitHub/Gitee for connection/import/repository registration and explicitly identify PR/MR, CI, comments and merge as later-stage work.
- Required backend and frontend checks pass; plan status/checklist reflects actual verification.

## 5. Deviations & Change Log
- 2026-12-10: Scope confirmed with user: GitLab login retained and implemented; GitHub/Gitee linked per GitLab user; PostgreSQL via pgx; token encryption; cross-platform source/target selection. Full PR/MR, CI, comment and merge execution deferred after this MVP.
- 2026-12-10: Legacy-row upgrade requires an explicit GitLab numeric user ID to avoid silently assigning existing repositories/issues to the first arbitrary login.
- 2026-12-10: User confirmed retaining split-draft editing/saving; saving remains non-dispatching and is part of this MVP.
- 2026-12-10: Authentication model superseded by user decision: platform login is now local username/password; GitLab/GitHub/Gitee OAuth are settings-only repository integrations. See `changes/2026-12-10-local-auth-oauth-integrations/plan.md`.
