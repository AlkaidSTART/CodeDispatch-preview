import { useEffect, useId, useState } from 'react'
import {
  CheckCircleIcon,
  KeyIcon,
  PlugsConnectedIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useResetStoreOnUnmount } from '../../lib/useResetStoreOnUnmount'
import { PageContainer } from '../../components/layout/PageContainer'
import { Button, Field, Notice } from '../../components/ui'
import {
  createLLMGatewayClientKey,
  deleteLLMGatewayConnection,
  fetchLLMGatewayClientKeys,
  fetchLLMGatewayConfig,
  fetchLLMGatewayConnections,
  revokeLLMGatewayClientKey,
  saveLLMGatewayConfig,
  saveLLMGatewayConnection,
  testLLMGateway,
} from './api'
import { useModelsStore } from './state/modelsStore'
import type { LLMGatewayConnection, LLMProtocol } from './types'

const INPUT_CLASS =
  'w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none'

const PROTOCOL_OPTIONS: Array<{
  value: LLMProtocol
  label: string
  placeholder: string
}> = [
  {
    value: 'openai',
    label: 'OpenAI Chat Completions',
    placeholder: 'https://api.openai.com/v1',
  },
  {
    value: 'anthropic',
    label: 'Anthropic Messages',
    placeholder: 'https://api.anthropic.com',
  },
  {
    value: 'gemini',
    label: 'Gemini generateContent',
    placeholder: 'https://generativelanguage.googleapis.com/v1beta',
  },
]

function protocolLabel(protocol: LLMProtocol): string {
  return (
    PROTOCOL_OPTIONS.find((option) => option.value === protocol)?.label ??
    protocol
  )
}

export function ModelsPage() {
  const modelListId = useId()
  const [apiKey, setApiKey] = useState('')
  const [newModel, setNewModel] = useState('')
  const {
    loading,
    connections,
    selectedConnectionId,
    connectionName,
    protocol,
    baseUrl,
    clearApiKey,
    availableModels,
    defaultModel,
    codingModel,
    splitModel,
    reviewModel,
    clientKeys,
    newKeyName,
    createdKey,
    savingConnection,
    testing,
    deletingConnection,
    savingRoutes,
    savingKey,
    revokingKeyId,
    error,
    notice,
    testResult,
    applyConnections,
    applyClientKeys,
    selectConnection,
    applyRouteConfig,
    setLoading,
    setConnectionName,
    setProtocol,
    setBaseUrl,
    setClearApiKey,
    setAvailableModels,
    setDefaultModel,
    setCodingModel,
    setSplitModel,
    setReviewModel,
    setNewKeyName,
    setCreatedKey,
    setSavingConnection,
    setTesting,
    setDeletingConnection,
    setSavingRoutes,
    setSavingKey,
    setRevokingKeyId,
    setError,
    setNotice,
    setTestResult,
    reset,
  } = useModelsStore()
  const activeRef = useResetStoreOnUnmount(reset)
  const selectedConnection = connections.find(
    (connection) => connection.id === selectedConnectionId,
  )
  const protocolOption =
    PROTOCOL_OPTIONS.find((option) => option.value === protocol) ??
    PROTOCOL_OPTIONS[0]

  useEffect(() => {
    let alive = true
    void Promise.all([
      fetchLLMGatewayConnections(),
      fetchLLMGatewayClientKeys(),
      fetchLLMGatewayConfig(),
    ])
      .then(([loadedConnections, loadedKeys, routeConfig]) => {
        if (!alive) return
        applyConnections(loadedConnections)
        applyClientKeys(loadedKeys)
        applyRouteConfig(routeConfig)
        setApiKey('')
      })
      .catch((reason: unknown) => {
        if (alive) {
          setError(
            reason instanceof Error ? reason.message : '读取模型网关配置失败',
          )
        }
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [
    applyClientKeys,
    applyConnections,
    applyRouteConfig,
    setError,
    setLoading,
  ])

  function handleAddModel() {
    const trimmed = newModel.trim()
    if (!trimmed) return
    setAvailableModels((current) =>
      current.includes(trimmed) ? current : [...current, trimmed],
    )
    if (!defaultModel) setDefaultModel(trimmed)
    setNewModel('')
  }

  function handleSelectConnection(connection: LLMGatewayConnection | null) {
    setApiKey('')
    setNewModel('')
    selectConnection(connection)
  }

  async function handleTest() {
    setError('')
    setNotice('')
    setTestResult(null)
    setTesting(true)
    try {
      const result = await testLLMGateway({
        protocol,
        base_url: baseUrl.trim(),
        api_key: apiKey.trim(),
      })
      if (!activeRef.current) return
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
      if (activeRef.current) {
        setError(
          reason instanceof Error ? reason.message : '测试模型网关连通性失败',
        )
      }
    } finally {
      if (activeRef.current) setTesting(false)
    }
  }

  async function refreshConnections(nextSelectedId = selectedConnectionId) {
    const loaded = await fetchLLMGatewayConnections()
    if (!activeRef.current) return
    applyConnections(loaded)
    if (nextSelectedId) {
      const next = loaded.find((item) => item.id === nextSelectedId)
      if (next) selectConnection(next)
    }
  }

  async function handleSaveConnection(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSavingConnection(true)
    try {
      const saved = await saveLLMGatewayConnection(
        {
          name: connectionName.trim(),
          protocol,
          base_url: baseUrl.trim(),
          api_key: apiKey.trim(),
          clear_api_key: clearApiKey,
          available_models: availableModels,
        },
        selectedConnectionId || undefined,
      )
      if (!activeRef.current) return
      await refreshConnections(saved.id)
      setApiKey('')
      setClearApiKey(false)
      setNotice('模型网关连接已加密保存')
    } catch (reason) {
      if (activeRef.current) {
        setError(
          reason instanceof Error ? reason.message : '保存模型网关连接失败',
        )
      }
    } finally {
      if (activeRef.current) setSavingConnection(false)
    }
  }

  async function handleDeleteConnection() {
    if (!selectedConnectionId) return
    setError('')
    setNotice('')
    setDeletingConnection(true)
    try {
      await deleteLLMGatewayConnection(selectedConnectionId)
      if (!activeRef.current) return
      await refreshConnections('')
      setNotice('模型网关连接已删除')
    } catch (reason) {
      if (activeRef.current) {
        setError(
          reason instanceof Error ? reason.message : '删除模型网关连接失败',
        )
      }
    } finally {
      if (activeRef.current) setDeletingConnection(false)
    }
  }

  async function handleCreateClientKey(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSavingKey(true)
    try {
      const created = await createLLMGatewayClientKey(newKeyName.trim())
      if (!activeRef.current) return
      setCreatedKey(created)
      setNewKeyName('')
      applyClientKeys(await fetchLLMGatewayClientKeys())
      setNotice('客户端 API Key 已创建，请立即复制保存')
    } catch (reason) {
      if (activeRef.current) {
        setError(
          reason instanceof Error ? reason.message : '创建客户端 API Key 失败',
        )
      }
    } finally {
      if (activeRef.current) setSavingKey(false)
    }
  }

  async function handleRevokeClientKey(keyId: string) {
    setError('')
    setNotice('')
    setRevokingKeyId(keyId)
    try {
      await revokeLLMGatewayClientKey(keyId)
      if (!activeRef.current) return
      applyClientKeys(await fetchLLMGatewayClientKeys())
      setNotice('客户端 API Key 已撤销')
    } catch (reason) {
      if (activeRef.current) {
        setError(
          reason instanceof Error ? reason.message : '撤销客户端 API Key 失败',
        )
      }
    } finally {
      if (activeRef.current) setRevokingKeyId('')
    }
  }

  async function handleSaveRoutes(event: React.FormEvent) {
    event.preventDefault()
    const routeConnection = selectedConnection ?? connections[0]
    if (!routeConnection) return
    setError('')
    setNotice('')
    setSavingRoutes(true)
    try {
      await saveLLMGatewayConfig({
        base_url: routeConnection.base_url,
        api_key: '',
        clear_api_key: false,
        available_models: connections.flatMap(
          (connection) => connection.available_models,
        ),
        default_model: defaultModel.trim(),
        split_model: splitModel.trim(),
        coding_model: codingModel.trim(),
        review_model: reviewModel.trim(),
      })
      if (!activeRef.current) return
      setNotice('场景模型路由配置已保存')
    } catch (reason) {
      if (activeRef.current) {
        setError(
          reason instanceof Error ? reason.message : '保存场景模型路由失败',
        )
      }
    } finally {
      if (activeRef.current) setSavingRoutes(false)
    }
  }

  return (
    <PageContainer
      title="模型网关"
      badge="三协议互通"
      description="同时管理 OpenAI、Anthropic、Gemini 上游连接，并通过统一客户端 Key 提供三类兼容入口；当前 MVP 支持非流式文本生成。"
      actions={
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium ${
            connections.length > 0
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-neutral-200 bg-[#FAFAFA] text-neutral-500'
          }`}
        >
          <PlugsConnectedIcon size={14} />
          {connections.length > 0
            ? `${connections.length} 个上游连接`
            : '待配置'}
        </span>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}

      {loading ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-8 text-center text-[13px] text-neutral-500">
          正在读取模型网关配置…
        </div>
      ) : (
        <div className="space-y-5">
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-5">
            <div className="flex flex-col gap-3 border-b border-neutral-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-[14px] font-medium text-neutral-950">
                  上游协议连接
                </h2>
                <p className="mt-1 text-[12.5px] text-neutral-500">
                  每套连接独立保存协议、地址、密钥和模型清单，模型路由按连接清单消歧。
                </p>
              </div>
              <Button
                variant="secondary"
                size="md"
                leadingIcon={<PlusIcon size={14} />}
                onClick={() => handleSelectConnection(null)}
              >
                新增连接
              </Button>
            </div>

            {connections.length > 0 ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {connections.map((connection) => (
                  <button
                    key={connection.id}
                    type="button"
                    onClick={() => handleSelectConnection(connection)}
                    className={`rounded-xl border px-3 py-3 text-left transition-colors ${
                      connection.id === selectedConnectionId
                        ? 'border-neutral-900 bg-neutral-900 text-white'
                        : 'border-neutral-200 bg-[#FAFAFA] text-neutral-900 hover:border-neutral-300'
                    }`}
                  >
                    <span className="block truncate text-[13px] font-medium">
                      {connection.name}
                    </span>
                    <span
                      className={`mt-1 block text-[11.5px] ${
                        connection.id === selectedConnectionId
                          ? 'text-neutral-300'
                          : 'text-neutral-500'
                      }`}
                    >
                      {protocolLabel(connection.protocol)} ·{' '}
                      {connection.available_models.length} 个模型
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-xl border border-dashed border-neutral-200 p-4 text-[12.5px] text-neutral-500">
                尚未配置上游连接。请选择协议并新增第一条连接。
              </p>
            )}

            <form onSubmit={handleSaveConnection} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="连接名称">
                  <input
                    type="text"
                    value={connectionName}
                    onChange={(event) => setConnectionName(event.target.value)}
                    placeholder="例如 OpenAI 主线路"
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="协议类型">
                  <select
                    value={protocol}
                    onChange={(event) =>
                      setProtocol(event.target.value as LLMProtocol)
                    }
                    className={INPUT_CLASS}
                  >
                    {PROTOCOL_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="网关地址（Base URL）">
                  <input
                    type="url"
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder={protocolOption.placeholder}
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="上游 API Key">
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder={
                      selectedConnection?.has_api_key
                        ? `已保存 ${selectedConnection.api_key_hint ?? ''}，留空保留`
                        : '输入上游 API Key'
                    }
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>

              {selectedConnection?.has_api_key ? (
                <label className="flex items-center gap-2 text-[12.5px] text-neutral-600">
                  <input
                    type="checkbox"
                    checked={clearApiKey}
                    onChange={(event) => setClearApiKey(event.target.checked)}
                  />
                  清空已保存的上游 API Key
                </label>
              ) : null}

              <div className="rounded-xl border border-neutral-100 bg-[#FCFCFC] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13px] font-medium text-neutral-900">
                    可用模型
                  </h3>
                  {testResult ? (
                    <span
                      className={`inline-flex items-center gap-1 text-[12px] ${
                        testResult.ok ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {testResult.ok ? <CheckCircleIcon size={14} /> : null}
                      {testResult.message}（耗时 {testResult.latency_ms} ms）
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {availableModels.length > 0 ? (
                    availableModels.map((modelName) => (
                      <span
                        key={modelName}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[12px] font-medium text-neutral-800"
                      >
                        <span>{modelName}</span>
                        <button
                          type="button"
                          aria-label={`移除模型 ${modelName}`}
                          onClick={() =>
                            setAvailableModels((current) =>
                              current.filter((item) => item !== modelName),
                            )
                          }
                          className="rounded p-0.5 text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-800"
                        >
                          <XIcon size={12} />
                        </button>
                      </span>
                    ))
                  ) : (
                    <p className="text-[12.5px] text-neutral-400">
                      暂无可用模型，请测试拉取或手动添加。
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
                    placeholder="输入模型 ID，例如 gpt-4.1 / claude-sonnet-4"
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
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={handleTest}
                    disabled={testing || !baseUrl.trim()}
                  >
                    {testing ? '测试中…' : '测试连通并拉取模型'}
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  {selectedConnectionId ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      leadingIcon={<TrashIcon size={14} />}
                      onClick={handleDeleteConnection}
                      disabled={deletingConnection}
                    >
                      {deletingConnection ? '删除中…' : '删除连接'}
                    </Button>
                  ) : null}
                </div>
                <Button
                  type="submit"
                  disabled={
                    savingConnection ||
                    !connectionName.trim() ||
                    !baseUrl.trim()
                  }
                >
                  {savingConnection
                    ? '保存中…'
                    : selectedConnectionId
                      ? '保存连接'
                      : '创建连接'}
                </Button>
              </div>
            </form>
          </section>

          <section className="rounded-2xl border border-neutral-200/80 bg-white p-5">
            <div className="border-b border-neutral-100 pb-4">
              <h2 className="flex items-center gap-2 text-[14px] font-medium text-neutral-950">
                <KeyIcon size={16} /> 客户端 API Key
              </h2>
              <p className="mt-1 text-[12.5px] text-neutral-500">
                OpenAI 使用 Bearer，Anthropic 使用 x-api-key，Gemini 使用
                x-goog-api-key；明文仅在创建时显示一次。
              </p>
            </div>

            <form
              onSubmit={handleCreateClientKey}
              className="mt-4 flex flex-col gap-2 sm:flex-row"
            >
              <input
                aria-label="Key 名称"
                type="text"
                value={newKeyName}
                onChange={(event) => setNewKeyName(event.target.value)}
                placeholder="例如 OpenCode Runner"
                className={`${INPUT_CLASS} sm:max-w-sm`}
              />
              <Button type="submit" disabled={savingKey || !newKeyName.trim()}>
                {savingKey ? '生成中…' : '生成客户端 Key'}
              </Button>
            </form>

            {createdKey ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-[12.5px] font-medium text-amber-900">
                  新客户端 Key（仅显示一次）
                </p>
                <input
                  aria-label="新客户端 Key（仅显示一次）"
                  readOnly
                  value={createdKey.key}
                  className="mt-2 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-[12px] text-neutral-900"
                />
                <button
                  type="button"
                  onClick={() => setCreatedKey(null)}
                  className="mt-2 text-[12px] font-medium text-amber-800 underline"
                >
                  我已保存，隐藏该 Key
                </button>
              </div>
            ) : null}

            <div className="mt-4 space-y-2">
              {clientKeys.length > 0 ? (
                clientKeys.map((key) => (
                  <div
                    key={key.id}
                    className="flex flex-col gap-2 rounded-xl border border-neutral-200 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-[13px] font-medium text-neutral-900">
                        {key.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11.5px] text-neutral-500">
                        {key.key_prefix}
                        {key.revoked_at ? ' · 已撤销' : ' · 可用'}
                      </p>
                    </div>
                    {!key.revoked_at ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRevokeClientKey(key.id)}
                        disabled={revokingKeyId === key.id}
                      >
                        {revokingKeyId === key.id ? '撤销中…' : '撤销'}
                      </Button>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="text-[12.5px] text-neutral-400">
                  暂无客户端 Key。生成后即可被 OpenCode 或 Runner 调用。
                </p>
              )}
            </div>
          </section>

          <form
            onSubmit={handleSaveRoutes}
            className="rounded-2xl border border-neutral-200/80 bg-white p-5"
          >
            <div className="border-b border-neutral-100 pb-4">
              <h2 className="text-[14px] font-medium text-neutral-950">
                场景模型路由
              </h2>
              <p className="mt-1 text-[12.5px] text-neutral-500">
                保留现有编排阶段路由配置；模型清单汇总自所有上游连接。
              </p>
            </div>
            <datalist id={modelListId}>
              {connections.flatMap((connection) =>
                connection.available_models.map((modelName) => (
                  <option
                    key={`${connection.id}-${modelName}`}
                    value={modelName}
                  />
                )),
              )}
            </datalist>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="全局默认模型（Default）">
                <input
                  type="text"
                  list={modelListId}
                  value={defaultModel}
                  onChange={(event) => setDefaultModel(event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>
              <Field label="Agent 编码模型（OpenCode Coding）">
                <input
                  type="text"
                  list={modelListId}
                  value={codingModel}
                  onChange={(event) => setCodingModel(event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>
              <Field label="任务拆分模型（Issue Split）">
                <input
                  type="text"
                  list={modelListId}
                  value={splitModel}
                  onChange={(event) => setSplitModel(event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>
              <Field label="AI Review 模型（Diff 初审）">
                <input
                  type="text"
                  list={modelListId}
                  value={reviewModel}
                  onChange={(event) => setReviewModel(event.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
            <div className="mt-4 flex justify-end">
              <Button
                type="submit"
                disabled={savingRoutes || connections.length === 0}
              >
                {savingRoutes ? '保存中…' : '保存场景路由'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </PageContainer>
  )
}
