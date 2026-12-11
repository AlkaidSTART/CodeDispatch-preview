import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelsPage } from './index'
import type { LLMGatewayClientKey, LLMGatewayConnection } from './types'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ModelsPage', () => {
  it('manages a multi-protocol connection, scene routes, and client keys', async () => {
    let connections: LLMGatewayConnection[] = []
    let clientKeys: LLMGatewayClientKey[] = []
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >((input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (url === '/api/v1/llm/connections' && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            code: 0,
            message: 'ok',
            data: { items: connections },
          }),
        )
      }
      if (url === '/api/v1/llm/client-keys' && method === 'GET') {
        return Promise.resolve(
          jsonResponse({ code: 0, message: 'ok', data: { items: clientKeys } }),
        )
      }
      if (url === '/api/v1/llm/config' && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            code: 0,
            message: 'ok',
            data: {
              configured: false,
              source: 'none',
              base_url: '',
              has_api_key: false,
              available_models: [],
              default_model: '',
              split_model: '',
              coding_model: '',
              review_model: '',
            },
          }),
        )
      }
      if (url === '/api/v1/llm/test' && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            code: 0,
            message: 'ok',
            data: {
              ok: true,
              latency_ms: 42,
              models: ['claude-sonnet-4', 'claude-opus-4'],
              message: '连接成功，发现 2 个可用模型',
            },
          }),
        )
      }
      if (url === '/api/v1/llm/connections' && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >
        const saved: LLMGatewayConnection = {
          id: 'connection-1',
          name: String(payload.name),
          protocol: 'anthropic',
          base_url: String(payload.base_url),
          has_api_key: true,
          api_key_hint: 'sk-...cret',
          available_models: payload.available_models as string[],
          created_at: '2026-12-11T00:00:00Z',
          updated_at: '2026-12-11T00:00:00Z',
        }
        connections = [saved]
        return Promise.resolve(
          jsonResponse({ code: 0, message: 'created', data: saved }, 201),
        )
      }
      if (url === '/api/v1/llm/client-keys' && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as {
          name: string
        }
        const created = {
          id: 'key-1',
          name: payload.name,
          key_prefix: 'cdgw_abc...',
          key: 'cdgw_abcdefghijklmnopqrstuvwxyz',
          created_at: '2026-12-11T00:00:00Z',
        }
        clientKeys = [
          {
            id: created.id,
            name: created.name,
            key_prefix: created.key_prefix,
            created_at: created.created_at,
          },
        ]
        return Promise.resolve(
          jsonResponse({ code: 0, message: 'created', data: created }, 201),
        )
      }
      if (url === '/api/v1/llm/client-keys/key-1' && method === 'DELETE') {
        clientKeys = clientKeys.map((key) => ({
          ...key,
          revoked_at: '2026-12-11T01:00:00Z',
        }))
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      if (url === '/api/v1/llm/config' && method === 'PUT') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >
        return Promise.resolve(
          jsonResponse({
            code: 0,
            message: 'ok',
            data: {
              configured: true,
              source: 'user',
              base_url: payload.base_url,
              has_api_key: true,
              available_models: payload.available_models,
              default_model: payload.default_model,
              split_model: payload.split_model,
              coding_model: payload.coding_model,
              review_model: payload.review_model,
            },
          }),
        )
      }
      return Promise.resolve(jsonResponse({ message: 'not found' }, 404))
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<ModelsPage />)

    expect(await screen.findByText(/尚未配置上游连接/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '新增连接' }))
    fireEvent.change(screen.getByLabelText('连接名称'), {
      target: { value: 'Claude 主线路' },
    })
    fireEvent.change(screen.getByLabelText('协议类型'), {
      target: { value: 'anthropic' },
    })
    fireEvent.change(screen.getByLabelText('网关地址（Base URL）'), {
      target: { value: 'https://api.anthropic.com' },
    })
    fireEvent.change(screen.getByLabelText('上游 API Key'), {
      target: { value: 'sk-ant-test-secret' },
    })

    fireEvent.click(screen.getByRole('button', { name: '测试连通并拉取模型' }))
    expect(
      await screen.findByText(/连接成功，发现 2 个可用模型（耗时 42 ms）/),
    ).toBeInTheDocument()
    expect(screen.getByText('claude-sonnet-4')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '创建连接' }))
    expect(
      await screen.findByText('模型网关连接已加密保存'),
    ).toBeInTheDocument()
    expect(await screen.findByText('Claude 主线路')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Key 名称'), {
      target: { value: 'OpenCode Runner' },
    })
    fireEvent.click(screen.getByRole('button', { name: '生成客户端 Key' }))
    expect(
      await screen.findByLabelText('新客户端 Key（仅显示一次）'),
    ).toHaveValue('cdgw_abcdefghijklmnopqrstuvwxyz')
    expect(await screen.findByText(/cdgw_abc\.\.\. · 可用/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '保存场景路由' }))
    expect(
      await screen.findByText('场景模型路由配置已保存'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '撤销' }))
    expect((await screen.findAllByText(/已撤销/)).length).toBeGreaterThan(0)

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/llm/connections',
        expect.objectContaining({ credentials: 'include' }),
      )
      const testCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url) === '/api/v1/llm/test' && init?.method === 'POST',
      )
      const connectionCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url) === '/api/v1/llm/connections' && init?.method === 'POST',
      )
      const routeCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url) === '/api/v1/llm/config' && init?.method === 'PUT',
      )
      const testBody = JSON.parse(String(testCall?.[1]?.body ?? '{}')) as {
        protocol?: string
      }
      const connectionBody = JSON.parse(
        String(connectionCall?.[1]?.body ?? '{}'),
      ) as { protocol?: string; api_key?: string }
      const routeBody = JSON.parse(String(routeCall?.[1]?.body ?? '{}')) as {
        base_url?: string
        default_model?: string
      }
      expect(testBody.protocol).toBe('anthropic')
      expect(connectionBody.protocol).toBe('anthropic')
      expect(connectionBody.api_key).toBe('sk-ant-test-secret')
      expect(routeBody.base_url).toBe('https://api.anthropic.com')
      expect(routeBody.default_model).toBe('claude-sonnet-4')
    })
  })
})
