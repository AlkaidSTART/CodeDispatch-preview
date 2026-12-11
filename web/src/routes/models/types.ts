export type LLMConfigSource = 'user' | 'env' | 'none'
export type LLMProtocol = 'openai' | 'anthropic' | 'gemini'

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

export interface LLMGatewayConnection {
  id: string
  name: string
  protocol: LLMProtocol
  base_url: string
  has_api_key: boolean
  api_key_hint?: string
  available_models: string[]
  created_at?: string
  updated_at?: string
}

export interface LLMGatewayConnectionInput {
  name: string
  protocol: LLMProtocol
  base_url: string
  api_key: string
  clear_api_key: boolean
  available_models: string[]
}

export interface LLMGatewayTestInput {
  protocol: LLMProtocol
  base_url: string
  api_key: string
}

export interface LLMGatewayTestResult {
  ok: boolean
  latency_ms: number
  models: string[]
  message: string
}

export interface LLMGatewayClientKey {
  id: string
  name: string
  key_prefix: string
  created_at: string
  revoked_at?: string
  last_used_at?: string
}

export interface LLMGatewayClientKeyCreated extends LLMGatewayClientKey {
  key: string
}
