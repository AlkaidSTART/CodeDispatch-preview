import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelsPage } from './index'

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
  it('loads gateway config, probes models, and saves routing settings', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >((input, init) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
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
                models: ['claude-sonnet-4', 'gpt-4.1'],
                message: '连接成功，发现 2 个可用模型',
              },
            }),
          )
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
                api_key_hint: 'sk-...1234',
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
      },
    )
    vi.stubGlobal('fetch', fetchMock)

    render(<ModelsPage />)

    const baseUrlInput = await screen.findByLabelText('网关地址（Base URL）')
    fireEvent.change(baseUrlInput, {
      target: { value: 'https://llm-gateway.example.com/v1' },
    })

    const apiKeyInput = screen.getByLabelText('网关 API Key')
    fireEvent.change(apiKeyInput, {
      target: { value: 'sk-test-secret-1234' },
    })

    fireEvent.click(screen.getByRole('button', { name: '测试连通并拉取模型' }))

    expect(
      await screen.findByText(/连接成功，发现 2 个可用模型（耗时 42 ms）/),
    ).toBeInTheDocument()
    expect(screen.getByText('claude-sonnet-4')).toBeInTheDocument()
    expect(screen.getByText('gpt-4.1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '保存网关配置' }))

    expect(
      await screen.findByText('LLM 网关与模型路由配置已加密保存'),
    ).toBeInTheDocument()
    expect(screen.getByText('网关已就绪')).toBeInTheDocument()

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url) === '/api/v1/llm/config' && init?.method === 'PUT',
      )
      expect(putCall).toBeTruthy()
      const savedBody = JSON.parse(String(putCall?.[1]?.body ?? '{}')) as {
        base_url: string
        api_key: string
        available_models: string[]
        default_model: string
        coding_model: string
      }
      expect(savedBody.base_url).toBe('https://llm-gateway.example.com/v1')
      expect(savedBody.api_key).toBe('sk-test-secret-1234')
      expect(savedBody.available_models).toEqual(['claude-sonnet-4', 'gpt-4.1'])
      expect(savedBody.default_model).toBe('claude-sonnet-4')
      expect(savedBody.coding_model).toBe('claude-sonnet-4')
    })
  })
})
