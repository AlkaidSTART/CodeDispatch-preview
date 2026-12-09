# 前端 AI 研发编排工作台 — 产品需求文档 (PRD)

> **文档状态**：v1.0（基线已确认）  
> **目标用户**：内部前端研发团队  
> **托管环境**：自建 GitLab Community Edition v18.5.2  
> **平台技术栈**：Go（Gin / Echo）+ React（TypeScript）+ PostgreSQL + Asynq / Redis

---

## 1. 产品背景与定位

### 1.1 背景与痛点
在前端团队日常研发中，需求（Issue）通常集中在一个需求/Issue 仓库中管理，但实际代码改动往往分散在多个业务仓库、组件库或工具仓库中。使用 AI Coding Agent 辅助开发时，直接让成员在本地各自运行存在以下痛点：
- **缺乏统一编排**：跨仓库需求的拆解、分发、进度追踪和合并依赖人工同步，容易遗漏。
- **环境与质量难统一**：本地环境不一致，缺乏统一的前端工具链自检（lint / 类型检查 / 单测 / 构建）和页面效果验证。
- **合并风险高**：多 Issue 并行改动同一仓库时容易产生代码冲突，且 GitLab 社区版（CE）缺少强制审批规则和 Merge Train，全自动合并风险不可控。
- **模型与权限分散**：多模型 API Key 分散管理，难以统计成本和审计，且需要严格限制 Agent 的代码合并权限。

### 1.2 核心定位
本平台定位为**面向内部前端团队的跨仓库 AI 研发编排工作台（变更编排状态机 + 人工审查工作台）**：
- **核心能力**：将 Issue 仓库中的需求拆解为多个子任务，分发至独立的 Docker 隔离环境中由 AI Coding Agent 执行编码与自检，自动发起 MR 并关联母 Issue；通过**关键节点人工卡口（拆分确认 + 合并确认）**保障质量，最终通过安全合并队列完成代码合入与 Issue 闭环。
- **设计原则**：
  - **GitLab 作为真实数据源（Source of Truth）**：Issue、代码分支、MR、CI 状态均保留在 GitLab，平台只维护拆解计划（Plan）、编排状态与合并队列。
  - **执行与验证分离**：所有 Agent 任务在中央 `agent-runner` 仓库的 Docker Runner 中执行，业务仓库零侵入，仍由各业务仓库原有 CI 负责 MR 验证。
  - **人机协同，关键卡口不可绕过**：AI 负责拆解建议与编码执行，人负责把控拆解颗粒度与最终合并放行。

### 1.3 非目标（Non-Goals）
- 不替代 GitLab 本身的代码托管、Code Review 评论区或常规 CI/CD 流水线。
- 不做通用型跨部门项目管理系统（如 Jira / Linear 的排期、工时、甘特图）。
- 第一阶段不做完全无人值守的"全自动合并"，也不强制要求复杂的跨仓库 DAG 自动依赖编排（支持轻量级手动顺序控制即可）。

---

## 2. 用户角色与核心场景

### 2.1 角色定义

| 角色 | 职责与权限 |
|---|---|
| **研发工程师（发起人 / 审查人）** | 导入 Issue、编辑并确认拆分计划、查看子任务执行进度与效果截图、对 MR 评论打回重做、点击确认合并。 |
| **平台管理员（Team Lead / DevOps）** | 配置 GitLab 接入凭证、登记纳管的业务仓库、管理 LLM 网关与可用模型列表、维护 `agent-runner` 镜像及全局安全策略。 |
| **AI Coding Agent（系统执行者）** | 仅持有目标仓库 Developer 权限（**无合并受保护分支权限**），负责在隔离容器中拉取代码、按指令修改、执行前端校验、推送分支并创建 MR。 |

### 2.2 端到端核心流程

```mermaid
flowchart TD
    A["1. 导入母 Issue (来自 Issue 仓库)"] --> B["2. LLM 生成拆分草案"]
    B --> C{"人工卡口①: 确认拆分计划"}
    C -- "调整颗粒度 / 仓库 / 顺序 / Prompt" --> C
    C -- "确认执行" --> D["3. 并行/按序触发中央 agent-runner"]
    D --> E["4. Docker 隔离容器执行: Clone -> Agent 编码 -> 自检 -> Push -> 创建 MR"]
    E --> F["5. 业务仓库 CI 验证 + AI Review + Playwright 截图"]
    F --> G{"人工卡口②: 审查与合并确认"}
    G -- "打回重做 (附带修改意见/MR 评论)" --> D
    G -- "确认合并" --> H["6. 进入同仓库串行合并队列: Rebase -> 重跑 CI -> 合并"]
    H --> I{"母 Issue 下所有子任务均已合并?"}
    I -- "否" --> J["回写进度评论到母 Issue (如 2/3 已合并)"]
    I -- "是" --> K["回写完成汇总并自动关闭母 Issue"]
```

---

## 3. 核心状态机与跨仓库关联规则

### 3.1 母任务（Issue Plan）状态机
- `DRAFT`（待拆分）：已导入 Issue，等待生成或正在生成拆分草案。
- `PENDING_APPROVAL`（待确认拆分）：草案已生成，等待人工卡口①确认。
- `RUNNING`（执行中）：子任务已派发，存在未完成的子任务。
- `PARTIAL_MERGED`（部分合并）：已有部分子任务合并，其余仍在执行或待审查。
- `COMPLETED`（已完成）：全部子任务合并完成，母 Issue 已关闭。
- `CANCELLED`（已取消）：人工中止该编排任务。

### 3.2 子任务（SubTask）状态机

```mermaid
stateDiagram-v2
    [*] --> QUEUED: 确认拆分计划
    QUEUED --> RUNNING: 触发 agent-runner Pipeline
    RUNNING --> FAILED: 容器异常 / 自检失败 / 超时
    RUNNING --> MR_OPENED: 自动推送分支并创建 MR
    MR_OPENED --> CI_RUNNING: 业务仓库 CI 启动
    CI_RUNNING --> CI_FAILED: 业务 CI 失败
    CI_RUNNING --> READY_FOR_REVIEW: CI 通过 + 截图/Review 就绪
    CI_FAILED --> RUNNING: 人工或自动打回重做
    FAILED --> RUNNING: 人工重试 / 调整 Prompt 重做
    READY_FOR_REVIEW --> RUNNING: 人工卡口②打回重做
    READY_FOR_REVIEW --> MERGE_QUEUED: 人工卡口②确认合并
    MERGE_QUEUED --> MERGING: 轮到该仓库串行合并 (Rebase + CI)
    MERGING --> CONFLICT: Rebase 冲突或重跑 CI 失败
    CONFLICT --> RUNNING: 打回 Agent 解决冲突
    MERGING --> MERGED: GitLab 合并成功
    MERGED --> [*]
```

### 3.3 MR 与母 Issue 关联规范
- **禁止使用 `Closes` 关键字**：一个母 Issue 可能对应多个仓库的多个 MR，使用 `Closes` 会导致第一个 MR 合并时误关母 Issue。
- **统一使用跨项目引用**：每个子任务创建的 MR 描述中自动写入 `Related to <issue_group>/<issue_repo>#<issue_iid>`，GitLab 会自动在母 Issue 时间线中建立关联记录。
- **进度回写与最终关闭**：每当子任务状态变更为 `MR_OPENED` 或 `MERGED`，平台在母 Issue 下更新进度汇总评论（例如 `进度：2/3 已合并`）；当所有子任务均到达 `MERGED` 后，平台自动调用 GitLab API 关闭母 Issue。

---

## 4. 功能需求详述

> 优先级说明：**P0** = MVP 必备；**P1** = 完整闭环必备；**P2** = 体验增强与高阶能力。

### 4.1 仓库与基础配置管理

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| CFG-01 | GitLab 实例接入 | 配置自建 GitLab 地址、Webhook Secret、平台高权限合并 Token（仅平台后端持有）及 Agent 低权限执行 Token（Developer 角色）。 | P0 |
| CFG-02 | Issue 仓库与业务仓库登记 | 登记作为任务来源的 Issue 仓库，以及可被派发任务的业务仓库列表（记录默认分支、技术栈标签、仓库简介/目录说明供拆分 LLM 参考、指定 Agent 镜像）。 | P0 |
| CFG-03 | 多模型与 LLM 网关管理 | 对接统一 LLM 网关（如 LiteLLM / new-api），支持配置多个外部大模型供应商（Claude / OpenAI / DeepSeek / 通义等）；支持分别为"任务拆分"、"Agent 编码"、"AI Review"指定默认模型。 | P0 |
| CFG-04 | Webhook 自动配置与健康检查 | 支持校验仓库 Webhook 连通性及 `agent-runner` Pipeline Trigger 可用性。 | P1 |
| CFG-05 | GitLab OAuth2 统一登录 | 直接对接自建 GitLab OAuth2 登录鉴权，平台用户与 GitLab 账号一一映射，保障人工卡口审批与操作审计日志的账号一致性。 | P0 |

### 4.2 Issue 导入与任务拆分（人工卡口①）

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| PLN-01 | Issue 同步与导入 | 支持通过 Issue 编号/链接手动导入，或通过 Webhook 监听特定 Label（如 `ai-ready`）自动导入 Issue 标题、正文、附件及评论上下文。 | P0 |
| PLN-02 | AI 自动拆分草案 | 基于 Issue 内容与已登记业务仓库的上下文描述，调用 LLM 生成结构化拆分草案：包含目标仓库、子任务标题、详细执行指令（Prompt）、预期改动范围。 | P0 |
| PLN-03 | 人工卡口①：拆分计划编辑与确认 | 提供可视化编辑界面，支持人工增删子任务、调整拆分颗粒度、修改目标仓库、润色执行 Prompt、为每个子任务选择指定模型；**必须人工点击"确认并派发"后才会触发执行**。 | P0 |
| PLN-04 | 轻量级先后顺序标记 | 支持在拆分计划中手动设置执行波次/先后顺序（如波次 1：公共组件库改完并合并；波次 2：业务项目升级引用），默认所有子任务为同一波次并行执行。 | P1 |

### 4.3 执行调度与 Docker 隔离运行

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| EXE-01 | 多 Issue 并行调度 | 支持同时运行多个母 Issue 及同一 Issue 下的多个无依赖子任务，通过队列控制全局并发上限，避免打满 Runner 资源或触发模型 API 限流。 | P0 |
| EXE-02 | 中央 `agent-runner` 隔离执行 | 平台通过 GitLab Pipeline Trigger API 触发中央 `agent-runner` 仓库；GitLab Runner 使用 Docker Executor 为每个子任务启动独立容器和独立分支（命名规范如 `ai/issue-<iid>-task-<id>`）。 | P0 |
| EXE-03 | 前端工具链自检 | 容器镜像内置 Node、pnpm/yarn、内网 npm 私服配置与依赖缓存；Agent 修改代码后自动依次执行 `lint` -> `typecheck` -> `unit test` -> `build`，失败时允许容器内自动重试修复（默认最多 2~3 轮），通过后才推送分支并开 MR。 | P0 |
| EXE-04 | 执行日志与状态追踪 | 平台通过 Webhook 接收 Pipeline 与 MR 状态事件，实时更新子任务状态，并提供直达 GitLab Job 日志与 MR 页面的链接。 | P0 |
| EXE-05 | 手动中止与重试 | 支持对执行中/失败的子任务执行"取消运行"或"修改 Prompt 后重试"。 | P0 |

### 4.4 审查工作台与人工卡口②

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| REV-01 | 跨仓库聚合审查视图 | 在母 Issue 详情页集中展示所有子任务的 MR 状态、业务仓库 CI 结果、代码变更统计（改动文件数/增删行数）及 diff 跳转链接。 | P0 |
| REV-02 | 人工卡口②：确认合并 | 每个子任务需满足"业务 CI 通过"且"人工点击确认合并"才会进入合并流程；支持单个子任务确认，也支持一键批量确认全部就绪子任务。 | P0 |
| REV-03 | 打回重做闭环 | 审查人在平台输入修改意见（或同步 GitLab MR 上的 Review 评论），点击"打回重做"后，平台将原上下文 + 审查意见组装为补充 Prompt，在同一分支上重新触发 Agent 修改并推送新 commit。 | P1 |
| REV-04 | Playwright 前端视觉截图 | 在 Agent 自检或 MR 验证阶段自动启动本地预览并截取受影响页面的截图，上传并嵌入 MR 描述与平台审查视图，辅助前端快速验收视觉效果。 | P1 |
| REV-05 | AI 辅助 Code Review | MR 创建后自动调用 LLM 对 diff 进行初审（检查潜在 Bug、类型安全、边界条件），生成审查摘要展示在人工卡口②界面，仅作辅助参考不替代人工决策。 | P2 |

### 4.5 安全合并队列与 Issue 闭环

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| MRG-01 | 同仓库串行合并队列 | 为每个业务仓库维护独立的串行合并队列（弥补 GitLab CE 无 Merge Train 的限制），同一时间一个仓库仅处理一个 MR 的合入，防止并发合并引入逻辑冲突。 | P1 |
| MRG-02 | 合并前 Rebase 与重跑 CI | 出队合并前，平台调用 GitLab API 将 MR 分支 rebase 到目标主分支最新 commit，等待业务仓库 CI 重新跑绿后再执行最终 Merge。 | P1 |
| MRG-03 | 冲突处理机制 | 若 rebase 发生冲突或重跑 CI 失败，任务标记为 `CONFLICT` 并移出合并队列（不阻塞后续 MR），通知审查人选择"打回给 Agent 自动解决冲突"或"人工介入"。 | P1 |
| MRG-04 | 母 Issue 进度回写与自动关闭 | 子任务 MR 创建/合并时自动在母 Issue 评论区更新进度汇总表；全部子任务合并完成后，平台自动关闭母 Issue。 | P0 |

---

## 5. 系统架构与技术方案概览

### 5.1 系统架构图

```mermaid
flowchart LR
    subgraph Platform ["Web 编排工作台 (Go + React)"]
        UI["React 前端工作台"]
        API["Go (Gin / Echo) 后端"]
        DB[("PostgreSQL (Plan/Task/Audit)")]
        MQ[("Redis + Asynq (调度/合并队列)")]
        UI <--> API
        API <--> DB
        API <--> MQ
    end

    subgraph LLM ["模型层"]
        GW["LLM 网关 (LiteLLM / new-api)"]
        EXT["外部大模型 API (Claude / GPT / DeepSeek 等)"]
        GW <--> EXT
    end

    subgraph GitLab ["自建 GitLab CE 18.5.2"]
        ISSUE["Issue 仓库"]
        RUNNER["中央 agent-runner 仓库 + Docker Runner"]
        REPOS["各前端业务仓库 + 原有 CI"]
    end

    API -- "1. 拆分 / AI Review (OpenAI 兼容 SDK)" --> GW
    API -- "2. Pipeline Trigger API" --> RUNNER
    RUNNER -- "3. Agent 编码调用" --> GW
    RUNNER -- "4. Clone / Push / 创建 MR (低权限 Token)" --> REPOS
    REPOS -- "5. Webhook (MR / Pipeline 事件)" --> API
    API -- "6. Rebase / 合并 / 回写与关闭 Issue (高权限 Token)" --> REPOS
    API -- "7. 同步与回写进度" --> ISSUE
```

### 5.2 核心技术选型

| 层级 | 推荐方案 | 说明 |
|---|---|---|
| 后端服务 | Go（Gin / Echo） | 高并发、低资源占用、单二进制部署简便；鉴权直接对接自建 GitLab OAuth2。 |
| 前端工作台 | React + TypeScript | 展示母 Issue 看板、拆分编辑器、聚合审查视图。 |
| 数据存储 | PostgreSQL + GORM / sqlc | 存储编排状态、拆分记录、审计日志、模型费用统计。 |
| 异步队列 | Redis + Asynq | 负责子任务并发调度、Webhook 异步消费、按仓库维度的串行合并队列。 |
| GitLab 集成 | `gitlab.com/gitlab-org/api/client-go` | GitLab 官方 Go SDK，完整覆盖 GitLab 18.5.2 的 Trigger、MR、Rebase、Issue API。 |
| 平台侧 LLM | `openai-go`（OpenAI 兼容客户端） | 通过统一 LLM 网关调用多模型，支持结构化输出（Structured Output），适合生成拆分 JSON。 |
| 执行侧 Agent | OpenCode / aider / OpenHands（可插拔） | 需支持 Headless CLI 运行与 OpenAI 兼容接口，以适配多模型网关。 |
| LLM 网关 | LiteLLM Proxy 或 new-api | 统一多模型接口、集中管控 API Key、限流、审计与费用统计。 |

---

## 6. 非功能性需求与安全合规

> [!IMPORTANT]
> **代码外发合规前置要求**：由于采用外部大模型 API，Agent 执行时会将业务仓库代码上下文发送至外部模型接口。项目上线前须确认团队/公司安全合规审批，并优先使用承诺**不将 API 数据用于模型训练**的企业级或官方 API 渠道。

1. **权限最小化与技术级卡口**：
   - 业务仓库默认主分支必须开启 Protected Branch（禁止 Developer 直接 push 或 merge）。
   - Agent 容器仅注入 Developer 权限 Token，**从权限层面杜绝 Agent 绕过平台私自合并代码**。
   - 只有平台后端持有 Maintainer/合并权限 Token，且代码逻辑强制校验"人工确认记录"后方可执行合并。
2. **容器安全与资源隔离**：
   - Docker Runner 禁止开启特权模式（no privileged / no DinD）。
   - 单个子任务容器配置 CPU、内存上限及执行超时时间（如默认 15 分钟超时强制终止）。
   - 容器出口网络仅放行内网 GitLab、内网 npm 私服及 LLM 网关地址。
3. **成本与可观测性**：
   - 每次拆分、编码、Review 请求均携带 `issue_id` / `subtask_id` 元数据透传至 LLM 网关，按任务和成员维度统计 Token 消耗与费用。
   - 所有人工卡口操作（确认拆分、打回、确认合并）记录完整操作审计日志（操作人、时间、操作内容）。

---

## 7. 版本规划与里程碑

### Phase 0：执行链路技术验证（1~2 周）
- **目标**：验证 AI Coding Agent 在团队真实前端仓库中的产出质量与可行性（**最关键前置验证**）。
- **交付物**：
  - 搭建 LLM 网关，接入 1~2 个候选外部模型。
  - 建立中央 `agent-runner` 仓库、前端基础镜像（Node + pnpm + 内网源）与 `.gitlab-ci.yml`。
  - 手动触发 Pipeline，跑通"Clone -> Agent 改代码 -> 本地 lint/build 自检 -> 推分支 -> 创建 MR 并 `Related to` 关联 Issue"。
  - 对比 2~3 款开源 Headless Agent 在实际前端需求上的效果并定型。

### Phase 1：MVP 工作台上线（2~3 周）
- **目标**：跑通端到端核心闭环（单/多仓库并行 + 双人工卡口 + Issue 自动闭环）。
- **交付物**：
  - 仓库与模型基础配置页。
  - Issue 导入 + LLM 拆分草案 + **人工卡口①**编辑确认。
  - 任务派发至 `agent-runner` + Webhook 状态同步。
  - 聚合审查视图 + **人工卡口②**确认合并 + 母 Issue 进度回写与全部完成后自动关闭。

### Phase 2：工程稳定性与前端体验增强（2~3 周）
- **目标**：解决多任务并发合并冲突，大幅提升前端审查效率。
- **交付物**：
  - 同仓库串行合并队列（自动 Rebase + 重跑 CI + 冲突处理）。
  - 评论打回重做闭环。
  - Playwright 页面视觉截图自动嵌入 MR 与审查视图。
  - 手动波次（先后顺序）编排支持组件库 -> 业务库联动场景。

### Phase 3：智能化与运营能力（持续迭代）
- **交付物**：
  - AI 辅助 Code Review 摘要。
  - Token 成本与研发提效指标看板（成功率、一次通过率、平均耗时）。
  - 仓库知识库/上下文自动索引（提升跨仓库拆分的准确率）。

---

## 8. 待确认事项与风险

| 编号 | 事项 | 影响范围 |
|---|---|---|
| Q1 | 外部 API 代码外发合规及网络出口策略（Runner 能否访问外网/代理） | 决定部署架构与模型供应商选择 |
| Q2 | 前端业务仓库的构建环境差异度（Node 版本、包管理器、是否有特殊系统依赖） | 决定 `agent-runner` 需要维护 1 个通用镜像还是多套镜像 |
| Q3 | 候选 Headless Agent 选型（OpenCode / aider / OpenHands）实测结论 | 决定 Phase 0 执行脚本与容器封装方式 |
