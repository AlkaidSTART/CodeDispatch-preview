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
