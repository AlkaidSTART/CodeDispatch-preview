import type {
  LLMGatewayClientKey,
  LLMGatewayClientKeyCreated,
  LLMGatewayConfig,
  LLMGatewayConfigInput,
  LLMGatewayConnection,
  LLMGatewayConnectionInput,
  LLMGatewayTestInput,
  LLMGatewayTestResult,
} from './types'

const API_BASE = ''

async function requestJSON<T>(
  path: string,
  init: RequestInit,
  fallbackMessage: string,
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers:
      init.body === undefined
        ? init.headers
        : { 'Content-Type': 'application/json', ...init.headers },
  })
  const payload = (await response.json().catch(() => ({}))) as {
    data?: T
    message?: string
  }
  if (!response.ok || payload.data === undefined) {
    throw new Error(payload.message ?? fallbackMessage)
  }
  return payload.data
}

export function fetchLLMGatewayConfig(): Promise<LLMGatewayConfig> {
  return requestJSON('/api/v1/llm/config', {}, '读取 LLM 网关配置失败')
}

export function saveLLMGatewayConfig(
  input: LLMGatewayConfigInput,
): Promise<LLMGatewayConfig> {
  return requestJSON(
    '/api/v1/llm/config',
    { method: 'PUT', body: JSON.stringify(input) },
    '保存 LLM 网关配置失败',
  )
}

export function testLLMGateway(
  input: LLMGatewayTestInput,
): Promise<LLMGatewayTestResult> {
  return requestJSON(
    '/api/v1/llm/test',
    { method: 'POST', body: JSON.stringify(input) },
    '测试 LLM 网关连通性失败',
  )
}

export async function fetchLLMGatewayConnections(): Promise<
  LLMGatewayConnection[]
> {
  const data = await requestJSON<{ items?: LLMGatewayConnection[] }>(
    '/api/v1/llm/connections',
    {},
    '读取模型网关连接失败',
  )
  return data.items ?? []
}

export function saveLLMGatewayConnection(
  input: LLMGatewayConnectionInput,
  connectionId?: string,
): Promise<LLMGatewayConnection> {
  return requestJSON(
    connectionId
      ? `/api/v1/llm/connections/${encodeURIComponent(connectionId)}`
      : '/api/v1/llm/connections',
    {
      method: connectionId ? 'PUT' : 'POST',
      body: JSON.stringify(input),
    },
    '保存模型网关连接失败',
  )
}

export async function deleteLLMGatewayConnection(
  connectionId: string,
): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/llm/connections/${encodeURIComponent(connectionId)}`,
    { method: 'DELETE', credentials: 'include' },
  )
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      message?: string
    }
    throw new Error(payload.message ?? '删除模型网关连接失败')
  }
}

export async function fetchLLMGatewayClientKeys(): Promise<
  LLMGatewayClientKey[]
> {
  const data = await requestJSON<{ items?: LLMGatewayClientKey[] }>(
    '/api/v1/llm/client-keys',
    {},
    '读取客户端 API Key 失败',
  )
  return data.items ?? []
}

export function createLLMGatewayClientKey(
  name: string,
): Promise<LLMGatewayClientKeyCreated> {
  return requestJSON(
    '/api/v1/llm/client-keys',
    { method: 'POST', body: JSON.stringify({ name }) },
    '创建客户端 API Key 失败',
  )
}

export async function revokeLLMGatewayClientKey(keyId: string): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/llm/client-keys/${encodeURIComponent(keyId)}`,
    { method: 'DELETE', credentials: 'include' },
  )
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      message?: string
    }
    throw new Error(payload.message ?? '撤销客户端 API Key 失败')
  }
}
