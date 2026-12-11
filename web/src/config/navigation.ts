import type { Icon } from '@phosphor-icons/react'
import {
  CpuIcon,
  GitBranchIcon,
  KanbanIcon,
  PulseIcon,
  SlidersHorizontalIcon,
  SparkleIcon,
  TrayIcon,
} from '@phosphor-icons/react'

export type SidebarRoutePath =
  | '/workbench'
  | '/inbox'
  | '/issues'
  | '/runs'
  | '/repos'
  | '/models'
  | '/settings'

export interface NavItem {
  to: SidebarRoutePath
  label: string
  description: string
  icon: Icon
}

export interface NavSection {
  id: string
  title: string
  items: NavItem[]
}

export const SIDEBAR_SECTIONS: NavSection[] = [
  {
    id: 'workspace',
    title: '工作区',
    items: [
      {
        to: '/workbench',
        label: 'AI 工作台',
        description: '对话式任务发起与上下文协作入口',
        icon: SparkleIcon,
      },
      {
        to: '/inbox',
        label: '待办中心',
        description: '已导入需求与待保存草案',
        icon: TrayIcon,
      },
      {
        to: '/issues',
        label: '任务编排',
        description: '母 Issue 列表与跨仓库计划',
        icon: KanbanIcon,
      },
      {
        to: '/runs',
        label: '执行监控',
        description: '全局 Agent 容器与并发槽位',
        icon: PulseIcon,
      },
    ],
  },
  {
    id: 'assets',
    title: '资产与配置',
    items: [
      {
        to: '/repos',
        label: '业务仓库',
        description: 'Issue 仓库与前端业务库登记',
        icon: GitBranchIcon,
      },
      {
        to: '/models',
        label: '模型网关',
        description: 'LLM 网关接入与场景模型路由',
        icon: CpuIcon,
      },
      {
        to: '/settings',
        label: '系统设置',
        description: '平台连接、账号与运行策略',
        icon: SlidersHorizontalIcon,
      },
    ],
  },
]
