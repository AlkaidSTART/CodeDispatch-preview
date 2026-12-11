export type WorkbenchModeId = 'default' | 'split' | 'code'

export type ApprovalPolicyId = 'ask' | 'auto' | 'plan_only'

export type ContextItemKind = 'repo' | 'issue'

export interface WorkbenchContextItem {
  id: string
  kind: ContextItemKind
  label: string
  subtitle?: string
}

export interface WorkbenchAttachment {
  id: string
  name: string
  size: number
  type: string
}

export interface WorkbenchModeOption {
  id: WorkbenchModeId
  label: string
  description: string
}

export interface ApprovalPolicyOption {
  id: ApprovalPolicyId
  label: string
  description: string
}

export interface WorkbenchPromptPreset {
  id: string
  label: string
  prompt: string
  mode: WorkbenchModeId
}

export interface WorkbenchMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  model?: string
  mode: WorkbenchModeId
  approvalPolicy: ApprovalPolicyId
  contexts: WorkbenchContextItem[]
  attachments: WorkbenchAttachment[]
}

export interface WorkbenchRemoteData {
  models: string[]
  defaultModel: string
  llmConfigured: boolean
  repos: WorkbenchContextItem[]
  issues: WorkbenchContextItem[]
}

export const WORKBENCH_MODES: WorkbenchModeOption[] = [
  {
    id: 'default',
    label: '默认',
    description: '通用研发问答、方案讨论与任务梳理',
  },
  {
    id: 'split',
    label: '需求拆解',
    description: '将母 Issue 拆分为跨仓库子任务与执行波次',
  },
  {
    id: 'code',
    label: '代码执行',
    description: '面向目标仓库生成改动计划与实现步骤',
  },
]

export const APPROVAL_POLICIES: ApprovalPolicyOption[] = [
  {
    id: 'ask',
    label: '请求批准',
    description: '涉及写操作或派发任务前先征求你的确认',
  },
  {
    id: 'auto',
    label: '自动执行',
    description: '按计划自动推进已授权的常规研发步骤',
  },
  {
    id: 'plan_only',
    label: '仅规划',
    description: '只输出分析与行动方案，不触发外部变更',
  },
]

export const WORKBENCH_QUICK_PROMPTS: WorkbenchPromptPreset[] = [
  {
    id: 'split-issue',
    label: '拆解跨仓库需求',
    prompt: '帮我分析当前母 Issue 的前后端影响范围，并按依赖关系拆分执行波次。',
    mode: 'split',
  },
  {
    id: 'review-scope',
    label: '评估改动风险',
    prompt: '结合已关联的业务仓库，评估本次需求的接口兼容性与回归测试重点。',
    mode: 'default',
  },
  {
    id: 'draft-subtasks',
    label: '生成子任务 Prompt',
    prompt: '为接下来的编码子任务起草清晰的执行 Prompt 与验收标准。',
    mode: 'code',
  },
  {
    id: 'triage-plan',
    label: '梳理研发待办',
    prompt: '帮我整理今天高优先级的研发任务，并给出推荐的推进顺序。',
    mode: 'default',
  },
]
