# 前端 AI 研发编排工作台 — 产品需求文档 (PRD)

> **文档状态**：v1.3（GitLab / GitHub / Gitee 多平台 + 自建 Outbound Runner 演进方案）
> **目标用户**：内部前端研发团队
> **平台范围**：CodeDispatch 本地账号用于平台登录；GitLab CE 18.5.2、GitHub.com、Gitee.com OAuth 用于仓库访问授权，三平台均支持 Issue 来源、目标代码仓库登记与跨平台变更交付
> **平台技术栈**：Go（Gin）+ React（TypeScript）+ PostgreSQL + 自建 Outbound Runner（Docker / Native 沙箱 + OpenCode）

---

## 1. 产品背景与定位

### 1.1 背景与痛点
在前端团队日常研发中，需求（Issue）通常集中在一个需求/Issue 仓库中管理，但实际代码改动往往分散在多个业务仓库、组件库或工具仓库中。使用 AI Coding Agent 辅助开发时，直接让成员在本地各自运行存在以下痛点：
- **缺乏统一编排**：跨仓库需求的拆解、分发、进度追踪和合并依赖人工同步，容易遗漏。
- **环境与质量难统一**：本地环境不一致，缺乏统一的前端工具链自检（lint / 类型检查 / 单测 / 构建）和页面效果验证。
- **合并风险高**：多 Issue 并行改动同一仓库时容易产生代码冲突；GitLab CE 缺少强制审批规则和 Merge Train，不同代码平台的保护分支和合并能力也不一致。
- **模型与权限分散**：多模型 API Key 分散管理，难以统计成本和审计，且需要严格限制 Agent 的代码合并权限。

### 1.2 核心定位
本平台定位为**面向内部前端团队的跨平台、跨仓库 AI 研发编排工作台（变更编排状态机 + 人工审查工作台）**：
- **首阶段已交付能力**：通过本地用户名/密码注册和登录；在系统设置中按当前本地账号连接 GitLab、GitHub、Gitee OAuth 并读取仓库权限；从三平台已登记的 Issue 仓库导入 Issue；登记三平台 Issue 仓库和目标代码仓库；编辑、配置目标仓库与执行波次并保存拆分草案；通过独立路由 `/models` 配置 LLM 网关与模型路由。来源 Issue 和目标仓库可以属于不同平台。
- **执行闭环演进方案**：采用借鉴 LoopForge 思路的**自建纯出站执行机器（Outbound Runner）+ 隔离沙箱**替代早期 GitLab CI Runner 方案——先在开发者本机（macOS Docker）跑通闭环，再平滑部署到 Linux 服务器集群；初期执行器采用 **OpenCode + LLM 网关**；跨仓库波次（Wave）之间强制经**人工确认 Review + 小弹窗二次确认**方可推进。
- **设计原则**：
  - **各代码平台作为各自数据源（Source of Truth）**：Issue、仓库、PR/MR、CI 状态和评论保留在对应平台，平台存储授权连接、拆解计划、跨平台任务关联、Runner 状态与编排状态。
  - **平台适配器隔离差异**：GitLab Merge Request 与 GitHub/Gitee Pull Request 统一映射为平台内的变更请求抽象；平台能力差异（CI、评论、合并策略、Webhook）按 Provider 能力标记处理。
  - **纯出站 Runner 与多驱动沙箱**：Runner 仅主动向控制面发起 HTTPS（及后续 WSS）出站连接，天然穿透本机与内网环境；任务通过 PostgreSQL 持久化队列 + 租约保活 + 后台 Sweeper 回收保证零丢失；执行期使用 Docker（及后续 Native `seatbelt`/`bwrap`）强隔离沙箱。
  - **人机协同，关键卡口不可绕过**：AI 负责拆解建议与编码执行，人负责把控拆解颗粒度（卡口①）、**波次间 Review 确认弹窗推进（卡口②）**与最终合并放行（卡口③）。

### 1.3 非目标（Non-Goals）
- 不替代 GitLab、GitHub、Gitee 本身的代码托管、Code Review 评论区或常规 CI/CD 流水线。
- 不做通用型跨部门项目管理系统（如 Jira / Linear 的排期、工时、甘特图）。
- 第一阶段不做完全无人值守的"全自动合并"，也不强制要求复杂的跨仓库 DAG 自动依赖编排（支持轻量级手动顺序控制即可）。

---

## 2. 用户角色与核心场景

### 2.1 角色定义

| 角色 | 职责与权限 |
|---|---|
| **研发工程师（发起人 / 审查人）** | 导入 Issue、编辑并确认拆分计划、查看子任务执行进度与效果截图、对 MR 评论打回重做、点击确认合并。 |
| **平台管理员（Team Lead / DevOps）** | 配置 GitLab、GitHub、Gitee OAuth 应用、LLM 网关与可用模型列表、登记纳管仓库、维护 `agent-runner` 镜像及全局安全策略。 |
| **AI Coding Agent（系统执行者）** | 后续执行阶段按目标仓库 Provider 获取最小必要权限（**无受保护分支合并权限**），在隔离容器中拉取代码、按指令修改、自检并创建对应平台的 PR/MR。 |

### 2.2 端到端核心流程

```mermaid
flowchart TD
    A["从 GitLab / GitHub / Gitee 导入母 Issue"] --> B["编辑拆分草案（配置目标仓库与 Wave 波次）"]
    B --> C["人工卡口①：确认拆分并派发 Wave 1"]
    C --> D["Outbound Runner 领单 → Docker 沙箱执行 OpenCode + 前端自检"]
    D --> E["推送分支并创建目标平台 PR/MR（Related to 关联）"]
    E --> F["人工卡口②：Review 当前波次 → 弹出确认小弹窗推进下一 Wave"]
    F -. 存在下一波次 .-> D
    F -- 全部波次完成 --> G["人工卡口③：确认合并（串行合并队列）并关闭母 Issue"]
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
    MERGING --> MERGED: 目标代码平台合并成功
    MERGED --> [*]
```

### 3.3 PR/MR 与母 Issue 关联规范
- **禁止使用 `Closes` 关键字**：一个母 Issue 可能对应多个仓库的多个 MR，使用 `Closes` 会导致第一个 MR 合并时误关母 Issue。
- **统一的内部关联记录**：每个子任务持久化来源 Provider/Issue ID、目标 Provider/仓库 ID 与 PR/MR URL；描述中的关联文案按目标平台语法生成，API 不支持跨项目引用的平台保留平台内链接。
- **进度回写与最终关闭**：子任务进入 `PR_OPENED`/`MR_OPENED` 或 `MERGED` 时，通过来源 Issue Provider adapter 回写进度；全部子任务合并后，通过来源 Provider API 关闭母 Issue。以上全链路回写列入后续平台闭环 MVP。

### 3.4 平台能力矩阵与交付阶段

| 能力 | GitLab | GitHub | Gitee | 首个多平台 MVP |
|---|---|---|---|---|
| 平台登录身份 | CodeDispatch 本地账号 | CodeDispatch 本地账号 | CodeDispatch 本地账号 | 支持 |
| OAuth 仓库授权 | 个人账号连接 | 个人账号连接 | 个人账号连接 | 支持 |
| Issue 读取与导入 | 支持 | 支持 | 支持 | 支持 |
| 仓库读取与登记 | 支持 | 支持 | 支持 | 支持 |
| Issue 来源与目标仓库跨平台路由 | 支持 | 支持 | 支持 | 允许独立选择并保存拆分草案 |
| 分支推送与 PR/MR 创建 | 后续适配 | 后续适配 | 后续适配 | 暂不支持 |
| CI/Webhook、评论回写与合并 | 后续适配 | 后续适配 | 后续适配 | 暂不支持 |

首阶段具体验收范围：本地账号注册、登录和退出可用；三平台 OAuth 配置状态与用户连接状态可见；GitLab/GitHub/Gitee 授权均绑定当前本地账号，令牌加密后存储，且 OAuth 不能用于平台登录；可登记三平台的 Issue 来源仓库和目标仓库，选择来源平台、仓库路径和 Issue 编号导入；拆分草案可增删子任务、分配任一已登记目标仓库、调整波次并版本化保存。保存接口只更新数据库草案，不执行派发。

---

## 4. 功能需求详述

> 优先级说明：**P0** = MVP 必备；**P1** = 完整闭环必备；**P2** = 体验增强与高阶能力。

### 4.1 仓库与基础配置管理

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| CFG-01 | 多平台授权连接 | GitLab、GitHub、Gitee OAuth 均仅用于仓库访问授权，按当前本地账号隔离；支持连接、重新授权和断开，访问令牌使用 AES-GCM 加密存储。 | P0 |
| CFG-02 | 仓库自动扫描与多用途登记 | 平台 OAuth 连接成功后自动扫描当前账号可访问的 GitLab/GitHub/Gitee 仓库；预览候选仓库并批量确认登记，同一仓库可同时作为 Issue 来源和目标代码仓库；记录平台、平台仓库 ID、默认分支、技术栈、仓库说明及 Agent 镜像。 | P0 |
| CFG-03 | 多模型与 LLM 网关配置路由（`/models`） | 提供独立一级路由 `/models` 同时管理 OpenAI Chat Completions、Anthropic Messages、Gemini `generateContent` 三类上游连接，支持加密保存各连接 Base URL 与 API Key、一键探测连通并拉取模型列表、客户端 API Key 生成/撤销、跨协议非流式文本转发，以及分别为"默认"、"任务拆分"、"Agent 编码"、"AI Review"指定模型路由。 | P0 |
| CFG-04 | Provider Webhook 配置与健康检查 | 按 GitLab/GitHub/Gitee adapter 配置和校验 PR/MR、CI、Issue 事件 Webhook 及中央 Runner 触发能力。 | P1 |
| CFG-05 | 本地账号登录 | 首次使用者创建唯一用户名和密码；密码使用 bcrypt 哈希存储，通过 HttpOnly Cookie 会话登录。代码平台 OAuth 不参与平台身份认证。 | P0 |

### 4.2 Issue 导入与任务拆分（人工卡口①）

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| PLN-01 | 多平台 Issue 同步与导入 | 首阶段可从已登记的 GitLab、GitHub、Gitee Issue 仓库通过项目路径和 Issue 编号手动导入；Webhook 自动导入及附件/评论上下文读取列入后续阶段。 | P0 |
| PLN-02 | AI 自动拆分草案 | 后续能力：基于 Issue 内容与已登记业务仓库的上下文描述，调用 LLM 生成结构化拆分草案。首阶段由用户手动编辑子任务，不调用 LLM 生成。 | 后续阶段 |
| PLN-03 | 拆分草案编辑与保存 | 首阶段提供可视化界面，支持人工增删子任务、调整颗粒度、修改跨平台目标仓库、润色 Prompt、调整波次并版本化保存。派发确认与 Agent 执行尚未开放。 | P0 |
| PLN-04 | 波次编排与人工 Review 确认推进弹窗 | 支持在拆分草案中设置执行波次（Wave）和波次内顺序；执行阶段 Wave N 全部子任务产出 PR/MR 后进入待审查状态，**必须由人工确认 Review 后才可推进至 Wave N+1**，点击推进时弹出确认小弹窗（展示本波次 PR/MR 状态、下一波次目标仓库预览、是否注入上游改动摘要及二次确认勾选）。 | P0 |

### 4.3 执行调度、Outbound Runner 与沙箱隔离运行

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| EXE-01 | 多 Issue 与波次并发调度 | 基于 PostgreSQL `runner_tasks` 持久化队列与租约机制（`lease_until` + 15s Sweeper 回收）控制并发上限；同 Wave 内无依赖子任务可并行，跨 Wave 严格经人工 Review 弹窗确认推进。 | P0 |
| EXE-02 | 自建 Outbound Runner（先本机 → 后服务器） | 独立 Go 守护进程 `codedispatch-runner`，通过一次性绑定码注册并纯出站连接控制面（HTTPS 长轮询领单/心跳/租约/日志上报，后续扩展 WSS 实时控制）；先运行在开发者本机，后续平滑部署至 Linux 服务器执行池。 | P0 |
| EXE-03 | 沙箱隔离与 OpenCode 前端自检 | 统一 `Sandbox` 抽象，首期使用 Docker 驱动（非特权、`--cap-drop=ALL`、资源限额、非 root UID 映射、任务级凭据内存注入与终态擦除），后续扩展 Native（macOS `seatbelt` / Linux `bwrap`）。容器内运行 OpenCode + LLM 网关改代码，执行 lint/type-check/test/build 自检并支持失败自动回炉。 | P0 |
| EXE-04 | 实时执行日志与状态追踪 | Runner 批量上报 `runner_task_events`（`(task_id, seq)` 去重），控制面展示实时执行日志、子任务状态与跨平台 PR/MR 链接。 | P0 |
| EXE-05 | 手动中止与重试 | 支持对执行中/失败的子任务下发取消信号（通过租约续期 / 控制查询感知）或修改 Prompt 后重试。 | P0 |

### 4.4 后续阶段：审查工作台与人工卡口②

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| REV-01 | 跨平台聚合审查视图 | 在母 Issue 详情页聚合 GitLab MR、GitHub/Gitee PR 状态、目标仓库 CI、改动统计及 diff 链接。 | 后续阶段 |
| REV-02 | 人工卡口②：确认合并 | 每个子任务需满足业务 CI 通过且人工确认才会进入合并流程。 | 后续阶段 |
| REV-03 | 打回重做闭环 | 审查意见从目标平台 PR/MR 评论统一映射，按对应 Provider API 回读，并在同一目标分支触发 Agent 修改。 | P1 |
| REV-04 | Playwright 前端视觉截图 | 在 Agent 自检或 MR 验证阶段自动启动本地预览并截取受影响页面的截图，上传并嵌入 MR 描述与平台审查视图，辅助前端快速验收视觉效果。 | P1 |
| REV-05 | AI 辅助 Code Review | MR 创建后自动调用 LLM 对 diff 进行初审（检查潜在 Bug、类型安全、边界条件），生成审查摘要展示在人工卡口②界面，仅作辅助参考不替代人工决策。 | P2 |

### 4.5 后续阶段：安全合并队列与 Issue 闭环

| 编号 | 功能项 | 需求描述 | 优先级 |
|---|---|---|---|
| MRG-01 | 同仓库串行合并队列 | 为每个 Provider 仓库维护独立合并队列，按目标平台是否提供 Merge Queue/Train 选择原生或平台串行策略。 | P1 |
| MRG-02 | 合并前同步主分支与重跑 CI | 出队前按 GitLab/GitHub/Gitee adapter 更新变更分支并等待目标仓库 CI 通过，再执行最终 Merge。 | P1 |
| MRG-03 | 冲突处理机制 | 若 rebase 发生冲突或重跑 CI 失败，任务标记为 `CONFLICT` 并移出合并队列（不阻塞后续 MR），通知审查人选择"打回给 Agent 自动解决冲突"或"人工介入"。 | P1 |
| MRG-04 | 母 Issue 进度回写与自动关闭 | 子任务 MR 创建/合并时自动在母 Issue 评论区更新进度汇总表；全部子任务合并完成后，平台自动关闭母 Issue。 | 后续阶段 |

---

## 5. 系统架构与技术方案概览

### 5.1 系统架构图

```mermaid
flowchart LR
    subgraph Platform ["Web 编排工作台 (Go + React)"]
        UI["React 前端工作台<br/>(/issues /models /runners /runs)"]
        API["Go (Gin) 控制面后端<br/>(波次调度 / Runner API / Sweeper)"]
        DB[("PostgreSQL<br/>(Plan/Task/LLMConfig/Runners/Tasks/Events)")]
        UI <--> API
        API <--> DB
    end

    subgraph RunnerNode ["执行机器 (Outbound Runner: 先本机 → 后服务器)"]
        DAEMON["codedispatch-runner Daemon<br/>(出站 HTTPS 长轮询/租约/日志)"]
        SANDBOX["隔离沙箱 (Docker / 后续 Native)<br/>(OpenCode + 前端工具链自检)"]
        DAEMON --> SANDBOX
    end

    subgraph LLM ["模型层"]
        GW["LLM 网关 (LiteLLM / new-api)"]
        EXT["外部大模型 API (Claude / GPT / DeepSeek 等)"]
        GW <--> EXT
    end

    subgraph Providers ["代码托管平台"]
        REPOS["GitLab / GitHub / Gitee<br/>仓库、Issue、PR/MR 与原有 CI"]
    end

    API -- "1. 拆分 / AI Review / 连通探测" --> GW
    DAEMON <-- "2. Outbound HTTPS (Register/Claim/Lease/Events/Complete)" --> API
    SANDBOX -- "3. OpenCode 编码调用 (动态注入网关 Key)" --> GW
    SANDBOX -- "4. Clone / Push 工作分支 (内存 Git Helper)" --> REPOS
    API -- "5. 创建 PR/MR · 进度回写 · 合并 (Provider Adapter)" --> REPOS
```

### 5.2 核心技术选型

| 层级 | 推荐方案 | 说明 |
|---|---|---|
| 后端服务 | Go（Gin） | 高并发、低资源占用、单二进制部署简便；本地账号会话与三平台 OAuth 仓库授权解耦。 |
| 前端工作台 | React + TypeScript | 展示母 Issue 看板、波次拆分编辑器、人工 Review 推进小弹窗、`/models` 网关配置页与聚合审查视图。 |
| 数据存储与任务队列 | PostgreSQL | 存储编排状态、加密 LLM 网关配置、Runner 注册表与 `runner_tasks` 持久化任务队列（基于行锁 + 租约 + Sweeper，MVP 阶段不强依赖 Redis）。 |
| 执行机器（Runner） | 自建 Go 二进制 `codedispatch-runner` | 纯出站 HTTPS 连接，借鉴 LoopForge Runner/Sandbox 方案；先跑开发者本机，后续零协议改造部署到 Linux 服务器。 |
| 沙箱隔离 | Docker（首期）+ Native `seatbelt`/`bwrap`（后续） | 默认非特权、`--cap-drop=ALL`、资源限额、任务级临时凭据注入与终态擦除。 |
| Provider 集成 | Go Provider adapter 接口 | 分别对接 GitLab、GitHub、Gitee REST/OAuth/Webhook；内部统一 Issue、Repository、PullRequest/MergeRequest、CI 状态模型。 |
| 执行侧 Agent | OpenCode（首期，后续可扩展多 CLI） | 支持 Headless CLI 运行；网关提供 OpenAI、Anthropic、Gemini 三类兼容入口。 |
| LLM 网关 | 内置三协议适配层 | 通过 `/models` 管理多套 OpenAI / Anthropic / Gemini 上游连接；MVP 支持非流式文本生成，流式、tools 与多模态后续迭代。 |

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
- **目标**：首个可验收多平台 MVP，完成本地账号登录、三平台授权连接、Issue 导入和仓库自动扫描登记。
- **交付物**：
  - CodeDispatch 本地账号注册/登录、GitLab/GitHub/Gitee 个人账号 OAuth 连接、三平台 Issue 导入，以及授权后的仓库自动扫描、预览和批量登记。
  - Issue 来源与目标代码仓库可跨平台选择，并持久化平台、仓库和 Issue 对象标识。
  - 登录、连接状态、Issue 导入和仓库扫描登记页面展示真实三平台状态；仓库支持 Issue 来源与目标代码仓库多用途。
  - Agent 执行、PR/MR 创建、CI/Webhook、评论、合并与母 Issue 回写属于后续 Provider 闭环阶段，首个 MVP 界面标明未开放。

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
| Q4 | 生产 OAuth Client、32 字节 Token 加密密钥及 HTTPS 域名配置 | 决定登录与平台连接是否可上线 |
| Q5 | 既有 GitLab 行的目标所有者 | 升级前设置 `LEGACY_DATA_OWNER_GITLAB_USER_ID`；存在旧数据但未设置时拒绝读取，避免错误分配或暴露数据 |
