import type { Purpose, Repository } from './types'

export const DEFAULT_PURPOSES: Purpose[] = ['issue', 'business']

export function repositoryPurposes(repo: Repository): Purpose[] {
  if (repo.purposes?.length) return repo.purposes
  if (repo.kind === 'issue' || repo.kind === 'business') return [repo.kind]
  return DEFAULT_PURPOSES
}

export function providerName(provider: string) {
  if (provider === 'gitlab') return 'GitLab'
  if (provider === 'github') return 'GitHub'
  if (provider === 'gitee') return 'Gitee'
  return '代码平台'
}

export function purposeLabel(purpose: Purpose) {
  return purpose === 'issue' ? 'Issue 来源' : 'Agent 目标'
}

export function stateLabel(state: string) {
  if (state === 'open' || state === 'opened') return '开放'
  if (state === 'closed') return '已关闭'
  if (state === 'merged') return '已合并'
  return state || '未知'
}

export function formatUpdatedAt(value: string) {
  if (!value) return '未知时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}
