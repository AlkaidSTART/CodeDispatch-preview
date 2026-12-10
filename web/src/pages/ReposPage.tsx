import { useEffect, useState } from 'react'
import {
  ArrowUpRightIcon,
  GitBranchIcon,
  PlusIcon,
  XIcon,
} from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

const API_BASE = ''
type Provider = {
  provider: string
  name: string
  connected: boolean
  configured: boolean
}
type Repo = {
  id: string
  provider: string
  kind: 'issue' | 'business'
  project_path: string
  name: string
  web_url: string
  default_branch: string
  description: string
  tech_stack: string[]
}
type Envelope<T> = { data?: T; message?: string }

export function ReposPage() {
  const [providers, setProviders] = useState<Provider[]>([])
  const [repos, setRepos] = useState<Repo[]>([])
  const [open, setOpen] = useState(false)
  const [provider, setProvider] = useState('gitlab')
  const [kind, setKind] = useState<'issue' | 'business'>('business')
  const [path, setPath] = useState('')
  const [description, setDescription] = useState('')
  const [techStack, setTechStack] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function fetchPageData() {
    const [settingsResponse, reposResponse] = await Promise.all([
      fetch(`${API_BASE}/api/v1/settings`, { credentials: 'include' }),
      fetch(`${API_BASE}/api/v1/repos`, { credentials: 'include' }),
    ])
    const settingsPayload = (await settingsResponse.json()) as Envelope<{
      providers: Provider[]
    }>
    const reposPayload = (await reposResponse.json()) as Envelope<{
      items: Repo[]
    }>
    if (!settingsResponse.ok || !reposResponse.ok)
      throw new Error('加载平台仓库失败')
    return {
      providers: settingsPayload.data?.providers ?? [],
      repos: reposPayload.data?.items ?? [],
    }
  }
  async function load() {
    const data = await fetchPageData()
    setProviders(data.providers)
    setRepos(data.repos)
  }

  useEffect(() => {
    let active = true
    void fetchPageData()
      .then((data) => {
        if (!active) return
        setProviders(data.providers)
        setRepos(data.repos)
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : '加载平台仓库失败',
          )
      })
    return () => {
      active = false
    }
  }, [])

  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE}/api/v1/repos`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          kind,
          project_path: path.trim(),
          description,
          tech_stack: techStack
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean),
        }),
      })
      const payload = (await response.json()) as Envelope<Repo>
      if (!response.ok) throw new Error(payload.message ?? '登记仓库失败')
      setOpen(false)
      setPath('')
      setDescription('')
      setTechStack('')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '登记仓库失败')
    } finally {
      setBusy(false)
    }
  }

  const selectedProvider = providers.find((item) => item.provider === provider)
  const issueRepos = repos.filter((repo) => repo.kind === 'issue')
  const businessRepos = repos.filter((repo) => repo.kind === 'business')
  const renderList = (items: Repo[], title: string, kindLabel: string) => (
    <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
      <div className="border-b border-neutral-100 bg-[#FAFAFA] px-5 py-3 text-[12px] font-medium text-neutral-600">
        {title} <span className="ml-1 text-neutral-400">{items.length}</span>
      </div>
      {items.length ? (
        <div className="divide-y divide-neutral-100">
          {items.map((repo) => (
            <div
              key={repo.id}
              className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600">
                  <GitBranchIcon size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span
                      title={repo.name}
                      className="min-w-0 truncate text-[13.5px] font-medium text-neutral-900"
                    >
                      {repo.name}
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-md border border-neutral-200 px-1.5 py-0.5 text-[10.5px] font-medium text-neutral-600">
                      {repo.provider}
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10.5px] text-neutral-500">
                      {kindLabel}
                    </span>
                  </div>
                  <p
                    title={`${repo.project_path}${repo.default_branch ? ` · ${repo.default_branch}` : ''}`}
                    className="mt-1 truncate font-mono text-[11.5px] text-neutral-500"
                  >
                    {repo.project_path}
                    {repo.default_branch ? ` · ${repo.default_branch}` : ''}
                  </p>
                  {repo.description ? (
                    <p
                      title={repo.description}
                      className="mt-1 line-clamp-1 break-words text-[12px] text-neutral-400"
                    >
                      {repo.description}
                    </p>
                  ) : null}
                </div>
              </div>
              <a
                href={repo.web_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 self-start whitespace-nowrap text-[12px] font-medium text-neutral-500 hover:text-neutral-900 sm:self-center"
              >
                打开仓库
                <ArrowUpRightIcon size={14} />
              </a>
            </div>
          ))}
        </div>
      ) : (
        <p className="px-5 py-7 text-[12.5px] text-neutral-500">
          尚未登记{kindLabel}。
        </p>
      )}
    </section>
  )

  return (
    <PageContainer
      title="业务仓库"
      badge="GitLab · GitHub · Gitee"
      description="登记三平台 Issue 来源仓库和 Agent 目标代码仓库；每个仓库由当前用户对应的平台 OAuth 授权验证。"
      actions={
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-neutral-800"
        >
          <PlusIcon size={14} weight="bold" />
          <span>登记仓库</span>
        </button>
      }
    >
      {error ? (
        <p
          role="alert"
          className="break-words rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700"
        >
          {error}
        </p>
      ) : null}
      {renderList(issueRepos, '需求来源', 'Issue 仓库')}
      {renderList(businessRepos, 'Agent 目标仓库', '代码仓库')}
      <section className="rounded-2xl border border-neutral-200/80 bg-white px-5 py-4">
        <h2 className="text-[13px] font-medium text-neutral-900">跨平台路由</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">
          来源 Issue 与目标仓库独立选择。例如 GitHub Issue 可拆解到 GitLab 或
          Gitee 代码仓库；当前阶段保存路由与仓库上下文，Agent 写入、PR/MR、CI
          和合并适配在后续阶段启用。
        </p>
      </section>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-neutral-950/25 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="register-repo-title"
            className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="register-repo-title"
                  className="text-[16px] font-semibold text-neutral-950"
                >
                  登记平台仓库
                </h2>
                <p className="mt-1 text-[12.5px] text-neutral-500">
                  仓库路径示例：organization/project
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setOpen(false)}
                className="shrink-0 rounded-md p-1 text-neutral-400 hover:bg-neutral-100"
              >
                <XIcon size={17} />
              </button>
            </div>
            <form
              onSubmit={(event) => void register(event)}
              className="mt-5 space-y-4"
            >
              <label className="block space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                平台
                <select
                  value={provider}
                  onChange={(event) => setProvider(event.target.value)}
                  className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px]"
                >
                  {providers.map((item) => (
                    <option
                      key={item.provider}
                      value={item.provider}
                      disabled={!item.connected}
                    >
                      {item.name}
                      {item.connected ? '' : ' · 未连接'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                仓库用途
                <select
                  value={kind}
                  onChange={(event) =>
                    setKind(event.target.value as 'issue' | 'business')
                  }
                  className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px]"
                >
                  <option value="issue">Issue 来源</option>
                  <option value="business">目标代码仓库</option>
                </select>
              </label>
              <label className="block space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                项目路径
                <input
                  required
                  value={path}
                  onChange={(event) => setPath(event.target.value)}
                  placeholder="organization/project"
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[13px]"
                />
              </label>
              {kind === 'business' ? (
                <>
                  <label className="block space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                    仓库说明
                    <textarea
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      rows={2}
                      className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[13px]"
                    />
                  </label>
                  <label className="block space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                    技术栈（逗号分隔）
                    <input
                      value={techStack}
                      onChange={(event) => setTechStack(event.target.value)}
                      placeholder="React, TypeScript, Vite"
                      className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[13px]"
                    />
                  </label>
                </>
              ) : null}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-neutral-200 px-3.5 py-2 text-[12.5px] font-medium text-neutral-700"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={
                    busy || !selectedProvider?.connected || !path.trim()
                  }
                  className="rounded-lg bg-neutral-950 px-3.5 py-2 text-[12.5px] font-medium text-white disabled:cursor-not-allowed disabled:bg-neutral-300"
                >
                  {busy ? '正在验证…' : '登记仓库'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </PageContainer>
  )
}
