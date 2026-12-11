import type { WorkflowTask } from './workflowLayout'

export type { WorkflowTask } from './workflowLayout'

export interface Issue {
  id: string
  provider: string
  project_path: string
  issue_iid: number
  title: string
  web_url: string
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
  status: string
  workflow_revision: number
  updated_at: string
  subtasks: WorkflowTask[]
}
