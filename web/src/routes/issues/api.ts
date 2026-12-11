import type { WorkflowTask } from './workflowLayout'
import { fetchRepositoryIssues, importRepositoryIssues } from '../repos/api'
import type {
  ImportIssueInput,
  Issue,
  IssueLabelCatalog,
  IssuePlan,
  IssueStateSyncResult,
  PageData,
  Provider,
  Repository,
} from './types'

export const scanRepositoryIssues = fetchRepositoryIssues
export const registerRepositoryIssues = importRepositoryIssues

const API_BASE = ''
type Envelope<T> = { data?: T; message?: string }

async function readEnvelope<T>(response: Response): Promise<Envelope<T>> {
  return (await response.json()) as Envelope<T>
}

export async function fetchIssuesPageData(): Promise<PageData> {
  const [issueResponse, repoResponse, settingsResponse] = await Promise.all([
    fetch(`${API_BASE}/api/v1/issues`, { credentials: 'include' }),
    fetch(`${API_BASE}/api/v1/repos`, { credentials: 'include' }),
    fetch(`${API_BASE}/api/v1/settings`, { credentials: 'include' }),
  ])
  const issuePayload = await readEnvelope<{ items: Issue[] }>(issueResponse)
  const repoPayload = await readEnvelope<{ items: Repository[] }>(repoResponse)
  const settingsPayload = await readEnvelope<{ providers: Provider[] }>(
    settingsResponse,
  )
  if (!issueResponse.ok || !repoResponse.ok || !settingsResponse.ok) {
    throw new Error(issuePayload.message ?? '加载任务数据失败')
  }
  return {
    issues: issuePayload.data?.items ?? [],
    repos: repoPayload.data?.items ?? [],
    providers: settingsPayload.data?.providers ?? [],
  }
}

export async function importIssue(input: ImportIssueInput): Promise<Issue> {
  const response = await fetch(`${API_BASE}/api/v1/issues/import`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const payload = await readEnvelope<Issue>(response)
  if (!response.ok) throw new Error(payload.message ?? '导入 Issue 失败')
  if (!payload.data) throw new Error('导入 Issue 失败')
  return payload.data
}

interface ApiEnvelope<T> {
  code?: number
  message?: string
  data: T
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const envelope = (await response.json()) as ApiEnvelope<T>
  if (!response.ok || (envelope.code !== undefined && envelope.code !== 0)) {
    throw new Error(envelope.message || '请求失败，请稍后重试')
  }
  return envelope.data
}

export function fetchIssuePlan(issueId: string): Promise<IssuePlan> {
  return request<IssuePlan>(`/issues/${encodeURIComponent(issueId)}`)
}

export function fetchIssueSourceDetail(
  issueId: string,
): Promise<import('../repos/types').RepositoryIssueDetail> {
  return request<import('../repos/types').RepositoryIssueDetail>(
    `/issues/${encodeURIComponent(issueId)}/source`,
  )
}

export function refreshIssueStates(limit = 50): Promise<IssueStateSyncResult> {
  return request<IssueStateSyncResult>(`/issues/refresh-state?limit=${limit}`, {
    method: 'POST',
  })
}

export function refreshIssueState(issueId: string): Promise<IssuePlan> {
  return request<IssuePlan>(
    `/issues/${encodeURIComponent(issueId)}/refresh-state`,
    { method: 'POST' },
  )
}

export function fetchIssueLabels(issueId: string): Promise<IssueLabelCatalog> {
  return request<IssueLabelCatalog>(
    `/issues/${encodeURIComponent(issueId)}/labels`,
  )
}

export function updateIssueLabels(
  issueId: string,
  labels: string[],
): Promise<IssuePlan> {
  return request<IssuePlan>(`/issues/${encodeURIComponent(issueId)}/labels`, {
    method: 'PUT',
    body: JSON.stringify({ labels }),
  })
}

export async function fetchWorkflowRepositories(): Promise<Repository[]> {
  const response = await request<{ items: Repository[] }>('/repos')
  return response.items.filter(
    (repo) => repo.purposes?.includes('business') ?? repo.kind === 'business',
  )
}

export function saveIssuePlan(
  issueId: string,
  expectedRevision: number,
  tasks: WorkflowTask[],
): Promise<IssuePlan> {
  return request<IssuePlan>(`/issues/${encodeURIComponent(issueId)}/plan`, {
    method: 'PUT',
    body: JSON.stringify({
      expected_revision: expectedRevision,
      subtasks: tasks.map(
        ({ id, title, prompt, repository_id, execution_wave, sort_order }) => ({
          ...(id.startsWith('new-') ? {} : { id }),
          title,
          prompt,
          repository_id,
          execution_wave,
          sort_order,
        }),
      ),
    }),
  })
}
