import type {
  LLMGatewayConfig,
  LLMGatewayConfigInput,
  LLMGatewayTestInput,
  LLMGatewayTestResult,
} from './types'

const API_BASE = ''

export async function fetchLLMGatewayConfig(): Promise<LLMGatewayConfig> {
  const response = await fetch(`${API_BASE}/api/v1/llm/config`, {
    credentials: 'include',
  })
  const payload = (await response.json()) as {
    data?: LLMGatewayConfig
    message?: string
  }
  if (!response.ok || !payload.data) {
    throw new Error(payload.message ?? '读取 LLM 网关配置失败')
  }
  return payload.data
}

export async function saveLLMGatewayConfig(
  input: LLMGatewayConfigInput,
): Promise<LLMGatewayConfig> {
  const response = await fetch(`${API_BASE}/api/v1/llm/config`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const payload = (await response.json()) as {
    data?: LLMGatewayConfig
    message?: string
  }
  if (!response.ok || !payload.data) {
    throw new Error(payload.message ?? '保存 LLM 网关配置失败')
  }
  return payload.data
}

export async function testLLMGateway(
  input: LLMGatewayTestInput,
): Promise<LLMGatewayTestResult> {
  const response = await fetch(`${API_BASE}/api/v1/llm/test`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const payload = (await response.json()) as {
    data?: LLMGatewayTestResult
    message?: string
  }
  if (!response.ok || !payload.data) {
    throw new Error(payload.message ?? '测试 LLM 网关连通性失败')
  }
  return payload.data
}
