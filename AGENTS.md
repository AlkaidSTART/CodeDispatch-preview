# AGENTS.md

This file defines the engineering constraints and workflow standards that AI agents must follow when developing, modifying, or delivering tasks in this repository. All development tasks must strictly adhere to these rules.

---

## 1. Core Principle: Small MVP Iterative Delivery

Every development task must be designed and delivered as a **small MVP (Minimum Viable Product)**:

- **Focused Scope**: Implement only the core end-to-end capability required for the current task. Avoid over-engineering and unrelated large-scale refactoring.
- **Clear Boundaries**: Explicitly define **In Scope** and **Out of Scope** items in the plan for each MVP.
- **Independently Verifiable**: Every iteration must deliver a complete, compilable, runnable, testable, and end-to-end verifiable increment—never a half-finished change.
- **Incremental Progress**: Break complex requirements into multiple small, independently verifiable MVP stages and deliver/confirm them step by step.

---

## 2. Requirement Clarification (No Blind Guessing)

When a user's request is ambiguous, missing key constraints, unclear in scope, or has multiple reasonable implementation approaches:

1. **Ask Before Coding**: Do not write production code or guess implementation details before core requirements are clarified.
2. **Structured Questions**: Ask concise, focused clarification questions and provide **2–4 concrete options** for each key decision (marking the recommended option along with pros/cons and impact) so the user can choose quickly.
3. **Confirm Before Planning**: Proceed to drafting `plan.md` and implementation only after the user confirms or selects an approach.

---

## 3. Change Plans & Status Write-Back (`changes/` Convention)

Every development task must have a dedicated plan tracked under the `changes/` directory:

### 3.1 Directory & File Naming
- Create a dedicated subdirectory under `changes/` for each task using the recommended format:
  `changes/<YYYY-MM-DD>-<short-kebab-name>/`
  Example: `changes/2026-12-09-user-auth-mvp/`
- Create the core plan file inside that directory: `plan.md`.

### 3.2 Required Structure for `plan.md`
`plan.md` should include at least the following sections:

```markdown
# <Task Name> (MVP)

- **Status**: Pending Confirmation / In Progress / Completed
- **Created**: YYYY-MM-DD

## 1. Goal & MVP Scope
- **Goal**: One-sentence summary of the core problem to solve
- **In Scope**: Explicitly included deliverables for this MVP
- **Out of Scope**: Explicitly excluded items deferred to future iterations

## 2. Technical Design
- Affected modules / files
- Key design decisions and interface contracts

## 3. Task Checklist
- [ ] Task 1: ...
- [ ] Task 2: ...
- [ ] Write / update test cases
- [ ] Run lint, type-check, and tests with zero errors

## 4. Acceptance Criteria
- Verifiable functional and quality criteria

## 5. Deviations & Change Log
- (Record reasons and approved changes here if the plan is adjusted during execution)
```

### 3.3 Status Write-Back Requirement
- After completing each key milestone and upon finishing the task, **always write the actual status back to the corresponding `plan.md`** (update checkboxes `[x]`, overall status, and final verification results).
- If any item is incomplete or deferred, record it honestly—never falsely mark incomplete items as done.

---

## 4. Strict Plan Adherence & Deviation Confirmation

- **Follow the Plan**: Execute strictly according to the current task's `plan.md`, including scope, directory layout, and technical design.
- **Ask on Any Deviation**: Never silently deviate from `plan.md` if any of the following occur during implementation:
  - The planned design proves infeasible or has a clear flaw;
  - Changes are required to core modules or public contracts outside the planned scope;
  - New third-party dependencies or infrastructure changes are needed;
  - Requirement boundaries shift or the effort expands significantly.
- **Deviation Procedure**: Pause the affected changes → explain the reason, impact, and options to the user → after user confirmation, update `plan.md` first (recording the change in "Deviations & Change Log") → then continue implementation.

---

## 5. Mandatory Testing & Lint Verification (Zero-Error Gate)

A task is **not complete** until tests are written/updated and all checks pass with zero errors:

### 5.1 Testing Requirements
- Write or update automated tests covering new/modified core logic, edge cases, and error paths.
- For bug fixes, add a regression test that reproduces the bug.

### 5.2 Repository Verification Commands

- **Backend (`backend/`, Go)**:
  - Formatting & static analysis: `gofmt -l .`, `go vet ./...` (and `golangci-lint run` if installed)
  - Unit tests: `cd backend && make test` (`go test -v ./...`)
  - Build check: `cd backend && make build`
- **Frontend (`frontend/`, React + TypeScript + Vite)**:
  - Lint check: `cd frontend && pnpm lint` (`oxlint`)
  - Type check & build: `cd frontend && pnpm build` (`tsc -b && vite build`)
  - Tests: If a frontend test runner (e.g., Vitest/Jest) is configured, run the full test suite and ensure all tests pass

### 5.3 Fix-Until-Green Loop
- If any test fails, or any build, type, or lint error/violation occurs, fix it immediately and re-run verification until everything passes cleanly.
- **Never** bypass failures by commenting out tests or weakening/disabling lint rules (e.g., adding arbitrary ignore directives).

---

## 6. Standard Development Workflow (Quick Reference)

1. **Receive Request** → Check clarity; if ambiguous, ask clarifying questions with options first.
2. **Define MVP** → Establish minimal viable scope and acceptance criteria.
3. **Create Plan** → Write the plan in `changes/<YYYY-MM-DD>-<slug>/plan.md`.
4. **Implement by Plan** → Follow `plan.md` strictly; confirm any deviation with the user and update the plan before proceeding.
5. **Test & Lint** → Add tests and run test suites, type-checks, linters, and builds until there are zero errors.
6. **Write Back Status** → Update task checkboxes, status, and verification results in `plan.md`.
7. **Self-Commit** → Commit only the current task's changes with a Conventional Commit message, then report the delivery and commit hash to the user.

---

## 7. Mandatory Self-Commit

After a development task is complete, all required checks pass with zero errors, and the task `plan.md` has been updated, the agent **must create a Git commit before reporting delivery**.

- **Commit Scope**: Include only files changed by the current task. Never commit unrelated pre-existing staged, unstaged, or untracked changes.
- **Commit Timing**: Commit only after implementation, testing, verification, and plan status write-back are complete.
- **Commit Message**: Use Conventional Commits and keep the header at or below 100 characters.
- **No Push by Default**: Do not push, open a pull request, or mutate the remote unless the user explicitly requests it.
- **No Validation Bypass**: Never use `--no-verify`, disable hooks, or otherwise bypass lint, test, or commit-message validation.
- **Failure Handling**: If the commit fails, fix the cause and retry. If a successful commit cannot be created, report the task as not fully delivered instead of claiming completion.
- **No Changes**: If the completed task produced no repository changes, no empty commit is required.
