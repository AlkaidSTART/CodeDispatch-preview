import { useEffect, useId, useState } from 'react'
import {
  CheckCircleIcon,
  PlugsConnectedIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react'
import { PageContainer } from '../../components/layout/PageContainer'
import { Button, Field, Notice } from '../../components/ui'
import {
  fetchLLMGatewayConfig,
  saveLLMGatewayConfig,
  testLLMGateway,
} from './api'
import type { LLMGatewayConfig, LLMGatewayTestResult } from './types'

const INPUT_CLASS =
  'w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none'

function sourceLabel(source: LLMGatewayConfig['source'] | undefined): string {
  if (source === 'user') return '个人加密配置'
  if (source === 'env') return '环境变量回退'
  return '尚未配置'
}

export function ModelsPage() {
  const modelListId = useId()
  const [loading, setLoading] = useState(true)
  const [config, setConfig] = useState<LLMGatewayConfig | null>(null)
  const [baseUrl, setBaseUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [clearApiKey, setClearApiKey] = useState(false)
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [newModel, setNewModel] = useState('')
  const [defaultModel, setDefaultModel] = useState('')
  const [codingModel, setCodingModel] = useState('')
  const [splitModel, setSplitModel] = useState('')
  const [reviewModel, setReviewModel] = useState('')

  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [testResult, setTestResult] = useState<LLMGatewayTestResult | null>(
    null,
  )

  function applyConfig(next: LLMGatewayConfig) {
    setConfig(next)
    setBaseUrl(next.base_url ?? '')
    setApiKey('')
    setClearApiKey(false)
    setAvailableModels(next.available_models ?? [])
    setDefaultModel(next.default_model ?? '')
    setCodingModel(next.coding_model ?? '')
    setSplitModel(next.split_model ?? '')
    setReviewModel(next.review_model ?? '')
  }

  useEffect(() => {
    let alive = true
    void fetchLLMGatewayConfig()
      .then((data) => {
        if (!alive) return
        applyConfig(data)
      })
      .catch((reason: unknown) => {
        if (alive) {
          setError(
            reason instanceof Error ? reason.message : '读取 LLM 网关配置失败',
          )
        }
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  function handleAddModel() {
    const trimmed = newModel.trim()
    if (!trimmed) return
    setAvailableModels((current) =>
      current.includes(trimmed) ? current : [...current, trimmed],
    )
    if (!defaultModel) setDefaultModel(trimmed)
    setNewModel('')
  }

  function handleRemoveModel(target: string) {
    setAvailableModels((current) => current.filter((item) => item !== target))
  }

  async function handleTest() {
    setError('')
    setNotice('')
    setTestResult(null)
    setTesting(true)
    try {
      const result = await testLLMGateway({
        base_url: baseUrl.trim(),
        api_key: apiKey.trim(),
      })
      setTestResult(result)
      if (result.ok && result.models.length > 0) {
        setAvailableModels((current) => {
          const merged = new Set([...result.models, ...current])
          return Array.from(merged)
        })
        if (!defaultModel) setDefaultModel(result.models[0])
        if (!codingModel) setCodingModel(result.models[0])
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '测试 LLM 网关连通性失败',
      )
    } finally {
      setTesting(false)
    }
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    try {
      const saved = await saveLLMGatewayConfig({
        base_url: baseUrl.trim(),
        api_key: apiKey.trim(),
        clear_api_key: clearApiKey,
        available_models: availableModels,
        default_model: defaultModel.trim(),
        split_model: splitModel.trim(),
        coding_model: codingModel.trim(),
        review_model: reviewModel.trim(),
      })
      applyConfig(saved)
      setNotice('LLM 网关与模型路由配置已加密保存')
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '保存 LLM 网关配置失败',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <PageContainer
      title="模型网关"
      badge="OpenAI 兼容网关"
      description="统一配置 LiteLLM / new-api 等 OpenAI 兼容网关，API Key 使用服务端 AES-GCM 加密存储，供 OpenCode 编码与后续 AI 编排使用。"
      actions={
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium ${
            config?.configured
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-neutral-200 bg-[#FAFAFA] text-neutral-500'
          }`}
        >
          {config?.configured ? (
            <CheckCircleIcon size={14} weight="fill" />
          ) : null}
          {config?.configured ? '网关已就绪' : '待配置'}
          <span className="text-neutral-400">·</span>
          <span>{sourceLabel(config?.source)}</span>
        </span>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {testResult ? (
        <Notice tone={testResult.ok ? 'success' : 'error'}>
          {testResult.message}（耗时 {testResult.latency_ms} ms）
        </Notice>
      ) : null}

      {loading ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-white px-5 py-8 text-[13px] text-neutral-500">
          正在读取模型网关配置…
        </div>
      ) : (
        <form
          onSubmit={(event) => void handleSave(event)}
          className="space-y-5"
        >
          {/* Gateway connection */}
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-5">
            <div className="flex flex-col justify-between gap-3 border-b border-neutral-100 pb-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-[14px] font-medium text-neutral-950">
                  网关接入信息
                </h2>
                <p className="mt-1 text-[12.5px] text-neutral-500">
                  支持任意 OpenAI 兼容接口（例如 LiteLLM、new-api
                  或内网代理），通常以
                  <code className="mx-1 rounded bg-neutral-100 px-1.5 py-0.5 text-[11.5px] text-neutral-700">
                    /v1
                  </code>
                  结尾。
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<PlugsConnectedIcon size={15} />}
                disabled={testing || !baseUrl.trim()}
                onClick={() => void handleTest()}
              >
                {testing ? '探测中…' : '测试连通并拉取模型'}
              </Button>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="网关地址（Base URL）">
                <input
                  type="url"
                  required
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="https://llm-gateway.example.com/v1"
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="网关 API Key">
                <div className="space-y-2">
                  <input
                    type="password"
                    autoComplete="off"
                    value={apiKey}
                    disabled={clearApiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder={
                      config?.has_api_key
                        ? `已加密保存（${config.api_key_hint || '****'}），留空则保持不变`
                        : 'sk-...'
                    }
                    className={INPUT_CLASS}
                  />
                  {config?.has_api_key ? (
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-neutral-500">
                      <input
                        type="checkbox"
                        checked={clearApiKey}
                        onChange={(event) => {
                          setClearApiKey(event.target.checked)
                          if (event.target.checked) setApiKey('')
                        }}
                        className="rounded border-neutral-300"
                      />
                      <span>保存时清空已存储的 API Key</span>
                    </label>
                  ) : null}
                </div>
              </Field>
            </div>
          </section>

          {/* Available models */}
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-5">
            <div className="border-b border-neutral-100 pb-4">
              <h2 className="text-[14px] font-medium text-neutral-950">
                可用模型清单
              </h2>
              <p className="mt-1 text-[12.5px] text-neutral-500">
                点击上方「测试连通并拉取模型」自动发现网关模型，也可以手动添加自定义模型
                ID。
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {availableModels.length > 0 ? (
                availableModels.map((modelName) => (
                  <span
                    key={modelName}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-[#FAFAFA] px-2.5 py-1 text-[12px] font-medium text-neutral-800"
                  >
                    <span>{modelName}</span>
                    <button
                      type="button"
                      aria-label={`移除模型 ${modelName}`}
                      onClick={() => handleRemoveModel(modelName)}
                      className="rounded p-0.5 text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-800"
                    >
                      <XIcon size={12} />
                    </button>
                  </span>
                ))
              ) : (
                <p className="text-[12.5px] text-neutral-400">
                  暂无可用模型，请拉取或手动添加。
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newModel}
                onChange={(event) => setNewModel(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    handleAddModel()
                  }
                }}
                placeholder="输入模型 ID，例如 claude-sonnet-4 / gpt-4.1 / deepseek-coder"
                className={`${INPUT_CLASS} sm:max-w-md`}
              />
              <Button
                variant="secondary"
                size="md"
                leadingIcon={<PlusIcon size={14} />}
                onClick={handleAddModel}
                disabled={!newModel.trim()}
              >
                添加模型
              </Button>
              {availableModels.length > 0 ? (
                <Button
                  variant="ghost"
                  size="md"
                  leadingIcon={<TrashIcon size={14} />}
                  onClick={() => setAvailableModels([])}
                >
                  清空清单
                </Button>
              ) : null}
            </div>
          </section>

          {/* Scenario routing */}
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-5">
            <div className="border-b border-neutral-100 pb-4">
              <h2 className="text-[14px] font-medium text-neutral-950">
                场景模型路由
              </h2>
              <p className="mt-1 text-[12.5px] text-neutral-500">
                为不同编排阶段指定默认模型；未单独指定的阶段将回退到「全局默认模型」。
              </p>
            </div>

            <datalist id={modelListId}>
              {availableModels.map((modelName) => (
                <option key={modelName} value={modelName} />
              ))}
            </datalist>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="全局默认模型（Default）">
                <input
                  type="text"
                  list={modelListId}
                  value={defaultModel}
                  onChange={(event) => setDefaultModel(event.target.value)}
                  placeholder="例如 claude-sonnet-4"
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="Agent 编码模型（OpenCode Coding）">
                <input
                  type="text"
                  list={modelListId}
                  value={codingModel}
                  onChange={(event) => setCodingModel(event.target.value)}
                  placeholder="留空则使用全局默认模型"
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="任务拆分模型（Issue Split）">
                <input
                  type="text"
                  list={modelListId}
                  value={splitModel}
                  onChange={(event) => setSplitModel(event.target.value)}
                  placeholder="留空则使用全局默认模型"
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label="AI Review 模型（Diff 初审）">
                <input
                  type="text"
                  list={modelListId}
                  value={reviewModel}
                  onChange={(event) => setReviewModel(event.target.value)}
                  placeholder="留空则使用全局默认模型"
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3">
            <Button type="submit" disabled={saving || !baseUrl.trim()}>
              {saving ? '保存中…' : '保存网关配置'}
            </Button>
          </div>
        </form>
      )}
    </PageContainer>
  )
}
