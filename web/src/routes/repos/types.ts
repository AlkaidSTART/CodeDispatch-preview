export type Purpose = 'issue' | 'business'

export interface Provider {
  provider: string
  name: string
  connected: boolean
  configured: boolean
}

export interface Repository {
  id: string
  provider: string
  kind?: Purpose
  purposes?: Purpose[]
  project_path: string
  name: string
  web_url: string
  default_branch: string
  description: string
  tech_stack: string[]
}

export interface Candidate {
  provider: string
  provider_project_id: string
  project_path: string
  name: string
  web_url: string
  clone_url: string
  default_branch: string
  description: string
  registered: boolean
  purposes: Purpose[]
}

export interface CandidateRow extends Candidate {
  selected: boolean
}

export interface BatchResult {
  created: number
  updated: number
}

export interface RepositoryIssueCandidate {
  number: number
  title: string
  state: string
  author: string
  labels: string[]
  web_url: string
  updated_at: string
  imported: boolean
}

export interface RepositoryIssuePage {
  items: RepositoryIssueCandidate[]
  page: number
  per_page: number
  has_more: boolean
}

export interface RepositoryPullRequest {
  number: number
  title: string
  state: string
  author: string
  web_url: string
  updated_at: string
}

export interface RepositoryPullRequestPage {
  items: RepositoryPullRequest[]
  page: number
  per_page: number
  has_more: boolean
}

export interface RepositoryComment {
  id: string
  author: string
  body: string
  created_at: string
  updated_at: string
}

export interface RepositoryIssueDetail {
  number: number
  title: string
  body: string
  state: string
  author: string
  labels: string[]
  web_url: string
  created_at: string
  updated_at: string
  imported: boolean
  issue_plan_id?: string
  live_sync_failed?: boolean
  comments: RepositoryComment[]
}

export interface RepositoryPullRequestDetail {
  number: number
  title: string
  body: string
  state: string
  author: string
  labels: string[]
  source_branch: string
  target_branch: string
  draft: boolean
  web_url: string
  created_at: string
  updated_at: string
  comments: RepositoryComment[]
}

export interface RepositoryIssueImportResult {
  items?: Array<{ id: string; issue_iid: number }>
  created: number
  updated: number
}
