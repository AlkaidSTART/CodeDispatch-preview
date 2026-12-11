import type { WorkflowTask } from './workflowLayout'

export type { WorkflowTask } from './workflowLayout'

export interface Issue {
  id: string
  provider: string
  project_path: string
  issue_iid: number
  title: string
  web_url: string
  state: string
  state_reason?: string
  source_updated_at?: string
  source_synced_at?: string
  labels: string[]
  status: string
}

export interface Repository {
  id: string
  provider: string
  project_path: string
  kind: string
  purposes?: string[]
  name: string
}

export interface Provider {
  provider: string
  name: string
  connected: boolean
  configured: boolean
}

export interface ImportIssueInput {
  provider: string
  project_path: string
  iid: number
}

export interface PageData {
  issues: Issue[]
  repos: Repository[]
  providers: Provider[]
}

export interface IssuePlan {
  id: string
  provider: string
  project_path: string
  issue_iid: number
  title: string
  description: string
  web_url: string
  state: string
  state_reason?: string
  source_updated_at?: string
  source_synced_at?: string
  labels: string[]
  status: string
  workflow_revision: number
  updated_at: string
  subtasks: WorkflowTask[]
}

export interface IssueStateSyncResult {
  checked: number
  updated: number
  failed: number
}

export interface IssueLabelInfo {
  name: string
  color: string
  description: string
}

export interface IssueLabelCatalog {
  selected: string[]
  available: IssueLabelInfo[]
}
