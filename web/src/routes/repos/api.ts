import type {
  BatchResult,
  Candidate,
  CandidateRow,
  Provider,
  Repository,
  RepositoryIssueDetail,
  RepositoryIssueImportResult,
  RepositoryIssuePage,
  RepositoryPullRequestDetail,
  RepositoryPullRequestPage,
} from './types'

const API_BASE = ''
type Envelope<T> = { data?: T; message?: string }

export interface RepositoryPageData {
  providers: Provider[]
  repos: Repository[]
}

export async function fetchRepositoryPageData(): Promise<RepositoryPageData> {
  const [settingsResponse, reposResponse] = await Promise.all([
    fetch(`${API_BASE}/api/v1/settings`, { credentials: 'include' }),
    fetch(`${API_BASE}/api/v1/repos`, { credentials: 'include' }),
  ])
  const settingsPayload = (await settingsResponse.json()) as Envelope<{
    providers: Provider[]
  }>
  const reposPayload = (await reposResponse.json()) as Envelope<{
    items: Repository[]
  }>
  if (!settingsResponse.ok || !reposResponse.ok) {
    throw new Error('加载平台仓库失败')
  }
  return {
    providers: settingsPayload.data?.providers ?? [],
    repos: reposPayload.data?.items ?? [],
  }
}

export async function fetchRepositoryCandidates(
  provider: string,
): Promise<Candidate[]> {
  const response = await fetch(
    `${API_BASE}/api/v1/repos/candidates?provider=${encodeURIComponent(provider)}`,
    { credentials: 'include' },
  )
  const payload = (await response.json()) as Envelope<{
    items: Candidate[]
  }>
  if (!response.ok) throw new Error(payload.message ?? '扫描平台仓库失败')
  return payload.data?.items ?? []
}

export async function registerRepositories(
  provider: string,
  candidates: CandidateRow[],
): Promise<BatchResult> {
  const response = await fetch(`${API_BASE}/api/v1/repos/batch`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider,
      repositories: candidates.map((candidate) => ({
        project_path: candidate.project_path,
        purposes: candidate.purposes,
      })),
    }),
  })
  const payload = (await response.json()) as Envelope<BatchResult>
  if (!response.ok) throw new Error(payload.message ?? '批量登记仓库失败')
  return payload.data ?? { created: 0, updated: 0 }
}

export async function deleteRepository(repositoryId: string): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/repos/${encodeURIComponent(repositoryId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
    },
  )
  const payload = (await response.json()) as Envelope<{ deleted: boolean }>
  if (!response.ok) throw new Error(payload.message ?? '删除仓库登记失败')
}

async function repositoryRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE}/api/v1${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const payload = (await response.json()) as Envelope<T>
  if (!response.ok) throw new Error(payload.message ?? '请求仓库数据失败')
  if (!payload.data) throw new Error('请求仓库数据失败')
  return payload.data
}

export function fetchRepository(repositoryId: string): Promise<Repository> {
  return repositoryRequest<Repository>(
    `/repos/${encodeURIComponent(repositoryId)}`,
  )
}

export function fetchRepositoryIssues(
  repositoryId: string,
  page = 1,
  perPage = 20,
): Promise<RepositoryIssuePage> {
  return repositoryRequest<RepositoryIssuePage>(
    `/repos/${encodeURIComponent(repositoryId)}/issues?page=${page}&per_page=${perPage}`,
  )
}

export function fetchRepositoryPullRequests(
  repositoryId: string,
  page = 1,
  perPage = 20,
): Promise<RepositoryPullRequestPage> {
  return repositoryRequest<RepositoryPullRequestPage>(
    `/repos/${encodeURIComponent(repositoryId)}/pulls?page=${page}&per_page=${perPage}`,
  )
}

export function fetchRepositoryIssueDetail(
  repositoryId: string,
  issueNumber: number,
): Promise<RepositoryIssueDetail> {
  return repositoryRequest<RepositoryIssueDetail>(
    `/repos/${encodeURIComponent(repositoryId)}/issues/${issueNumber}`,
  )
}

export function fetchRepositoryPullRequestDetail(
  repositoryId: string,
  pullNumber: number,
): Promise<RepositoryPullRequestDetail> {
  return repositoryRequest<RepositoryPullRequestDetail>(
    `/repos/${encodeURIComponent(repositoryId)}/pulls/${pullNumber}`,
  )
}

export function importRepositoryIssues(
  repositoryId: string,
  issueIids: number[],
): Promise<RepositoryIssueImportResult> {
  return repositoryRequest<RepositoryIssueImportResult>(
    `/repos/${encodeURIComponent(repositoryId)}/issues/import`,
    {
      method: 'POST',
      body: JSON.stringify({ issue_iids: issueIids }),
    },
  )
}
