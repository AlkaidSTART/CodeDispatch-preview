import type { Icon } from '@phosphor-icons/react'
import {
  GitBranchIcon,
  KanbanIcon,
  PulseIcon,
  SlidersHorizontalIcon,
  TrayIcon,
} from '@phosphor-icons/react'

export type SidebarRoutePath =
  '/inbox' | '/issues' | '/runs' | '/repos' | '/settings'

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
        to: '/inbox',
        label: '待办中心',
        description: '拆分确认与合并审查卡口',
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
        to: '/settings',
        label: '系统设置',
        description: 'GitLab 接入、LLM 网关与策略',
        icon: SlidersHorizontalIcon,
      },
    ],
  },
]
