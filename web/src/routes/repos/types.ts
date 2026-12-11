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

export interface RepositoryIssueImportResult {
  created: number
  updated: number
}
