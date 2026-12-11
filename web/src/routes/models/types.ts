export type LLMConfigSource = 'user' | 'env' | 'none'

export interface LLMGatewayConfig {
  configured: boolean
  source: LLMConfigSource
  base_url: string
  has_api_key: boolean
  api_key_hint?: string
  available_models: string[]
  default_model: string
  split_model: string
  coding_model: string
  review_model: string
  updated_at?: string
}

export interface LLMGatewayConfigInput {
  base_url: string
  api_key: string
  clear_api_key: boolean
  available_models: string[]
  default_model: string
  split_model: string
  coding_model: string
  review_model: string
}

export interface LLMGatewayTestInput {
  base_url: string
  api_key: string
}

export interface LLMGatewayTestResult {
  ok: boolean
  latency_ms: number
  models: string[]
  message: string
}
