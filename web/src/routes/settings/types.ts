export interface ProviderState {
  provider: string
  name: string
  configured: boolean
  connected: boolean
  account?: string
  base_url?: string
}

export interface Settings {
  providers: ProviderState[]
  llm?: { configured: boolean; base_url?: string; default_model?: string }
  policy?: {
    max_concurrent_runs: number
    run_timeout_seconds: number
    auto_retry_count: number
  }
}

export interface AuthMe {
  id: string
  username: string
  providers: { provider: string; account: string }[]
}

export interface SettingsPageData {
  settings: Settings | null
  username: string
}
