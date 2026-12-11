import type { LLMGatewayConfig } from '../models/types'
import type { WorkbenchContextItem, WorkbenchRemoteData } from './types'

const API_BASE = ''

type Envelope<T> = {
  data?: T
  message?: string
}

interface RepoSummary {
  id: string
  name: string
  project_path: string
  provider?: string
}

interface IssueSummary {
  id: string
  issue_iid: number
  title: string
  project_path: string
}

async function fetchJson<T>(path: string): Promise<T | null> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
  })
  if (!response.ok) {
    return null
  }
  const payload = (await response.json()) as Envelope<T>
  return payload.data ?? null
}

function uniqueModels(config: LLMGatewayConfig | null): string[] {
  if (!config) return []
  const candidates = [
    ...config.available_models,
    config.default_model,
    config.split_model,
    config.coding_model,
    config.review_model,
  ]
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of candidates) {
    const item = raw.trim()
    if (!item || seen.has(item)) continue
    seen.add(item)
    result.push(item)
  }
  return result
}

export async function fetchWorkbenchContext(): Promise<WorkbenchRemoteData> {
  const [llmResult, reposResult, issuesResult] = await Promise.allSettled([
    fetchJson<LLMGatewayConfig>('/api/v1/llm/config'),
    fetchJson<{ items?: RepoSummary[] }>('/api/v1/repos'),
    fetchJson<{ items?: IssueSummary[] }>('/api/v1/issues'),
  ])

  const llmConfig = llmResult.status === 'fulfilled' ? llmResult.value : null
  const repoItems =
    reposResult.status === 'fulfilled' ? (reposResult.value?.items ?? []) : []
  const issueItems =
    issuesResult.status === 'fulfilled' ? (issuesResult.value?.items ?? []) : []

  const models = uniqueModels(llmConfig)
  const defaultModel = llmConfig?.default_model?.trim() || models[0] || ''

  const repos: WorkbenchContextItem[] = repoItems.map((repo) => ({
    id: `repo:${repo.id}`,
    kind: 'repo',
    label: repo.name || repo.project_path,
    subtitle: repo.project_path,
  }))

  const issues: WorkbenchContextItem[] = issueItems.map((issue) => ({
    id: `issue:${issue.id}`,
    kind: 'issue',
    label: `#${issue.issue_iid} ${issue.title}`,
    subtitle: issue.project_path,
  }))

  return {
    models,
    defaultModel,
    llmConfigured: Boolean(llmConfig?.configured),
    repos,
    issues,
  }
}
