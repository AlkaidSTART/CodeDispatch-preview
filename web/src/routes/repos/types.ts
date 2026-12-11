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
