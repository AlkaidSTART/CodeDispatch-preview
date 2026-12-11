import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowUpRightIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

const API_BASE = ''
const STATUS_TABS = [
  '全部',
  '待拆分',
  '待确认拆分',
  '执行中',
  '部分合并',
  '已完成',
]
type Issue = {
  id: string
  provider: string
  project_path: string
  issue_iid: number
  title: string
  web_url: string
  status: string
}
type Repo = {
  id: string
  provider: string
  project_path: string
  kind: string
  purposes?: string[]
  name: string
}
type Provider = {
  provider: string
  name: string
  connected: boolean
  configured: boolean
}
type Envelope<T> = { data?: T; message?: string }
const PROVIDER_NAMES: Record<string, string> = {
  gitlab: 'GitLab',
  github: 'GitHub',
  gitee: 'Gitee',
}

export function IssuesPage() {
  const [issues, setIssues] = useState<Issue[]>([])
  const [repos, setRepos] = useState<Repo[]>([])
  const [providers, setProviders] = useState<Provider[]>([])
  const [open, setOpen] = useState(false)
  const [provider, setProvider] = useState('gitlab')
  const [projectPath, setProjectPath] = useState('')
  const [iid, setIid] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function fetchPageData() {
    const [issueResponse, repoResponse, settingsResponse] = await Promise.all([
      fetch(`${API_BASE}/api/v1/issues`, { credentials: 'include' }),
      fetch(`${API_BASE}/api/v1/repos`, { credentials: 'include' }),
      fetch(`${API_BASE}/api/v1/settings`, { credentials: 'include' }),
    ])
    const issuePayload = (await issueResponse.json()) as Envelope<{
      items: Issue[]
    }>
    const repoPayload = (await repoResponse.json()) as Envelope<{
      items: Repo[]
    }>
    const settingsPayload = (await settingsResponse.json()) as Envelope<{
      providers: Provider[]
    }>
    if (!issueResponse.ok || !repoResponse.ok || !settingsResponse.ok)
      throw new Error(issuePayload.message ?? '加载任务数据失败')
    return {
      issues: issuePayload.data?.items ?? [],
      repos: repoPayload.data?.items ?? [],
      providers: settingsPayload.data?.providers ?? [],
    }
  }
  async function load() {
    const data = await fetchPageData()
    setIssues(data.issues)
    setRepos(data.repos)
    setProviders(data.providers)
  }

  useEffect(() => {
    let active = true
    void fetchPageData()
      .then((data) => {
        if (!active) return
        setIssues(data.issues)
        setRepos(data.repos)
        setProviders(data.providers)
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : '加载任务数据失败',
          )
      })
    return () => {
      active = false
    }
  }, [])

  const availableRepos = repos.filter(
    (repo) =>
      (repo.purposes?.includes('issue') ?? repo.kind === 'issue') &&
      providers.find((item) => item.provider === repo.provider)?.connected,
  )
  const selectedProvider = providers.find((item) => item.provider === provider)

  async function importIssue(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE}/api/v1/issues/import`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          project_path: projectPath,
          iid: Number(iid),
        }),
      })
      const payload = (await response.json()) as Envelope<Issue>
      if (!response.ok) throw new Error(payload.message ?? '导入 Issue 失败')
      setOpen(false)
      setProjectPath('')
      setIid('')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '导入 Issue 失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageContainer
      title="任务编排"
      badge="GitLab · GitHub · Gitee"
      description="从 GitLab、GitHub 或 Gitee 导入 Issue，整理拆分草案并独立选择跨平台目标仓库。保存草案不会派发 Agent。"
      actions={
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-neutral-800"
        >
          <PlusIcon size={14} weight="bold" />
          <span>导入 Issue</span>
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
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_TABS.map((label, index) => (
          <span
            key={label}
            className={`rounded-full px-3 py-1 text-[12.5px] ${index === 0 ? 'bg-neutral-900 font-medium text-white' : 'border border-neutral-200/80 bg-white text-neutral-600'}`}
          >
            {label}
          </span>
        ))}
      </div>
      <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
        <div className="border-b border-neutral-100 bg-[#FAFAFA] px-6 py-3 text-[12px] font-medium text-neutral-500">
          已导入的母 Issue
        </div>
        {issues.length ? (
          <div className="divide-y divide-neutral-100">
            {issues.map((issue) => (
              <div
                key={issue.id}
                className="flex flex-col justify-between gap-3 px-6 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 whitespace-nowrap rounded-md border border-neutral-200 px-1.5 py-0.5 text-[10.5px] font-medium text-neutral-600">
                      {PROVIDER_NAMES[issue.provider] ?? issue.provider}
                    </span>
                    <span
                      title={`${issue.project_path} #${issue.issue_iid}`}
                      className="min-w-0 truncate font-mono text-[11px] text-neutral-400"
                    >
                      {issue.project_path} #{issue.issue_iid}
                    </span>
                  </div>
                  <p
                    title={issue.title}
                    className="mt-1.5 truncate text-[13.5px] font-medium text-neutral-900"
                  >
                    {issue.title}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <span className="whitespace-nowrap rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-600">
                    {issue.status}
                  </span>
                  <a
                    href={issue.web_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="打开来源 Issue"
                    className="shrink-0 text-neutral-400 hover:text-neutral-800"
                  >
                    <ArrowUpRightIcon size={16} />
                  </a>
                  <Link
                    to="/issues/$issueId"
                    params={{ issueId: issue.id }}
                    className="whitespace-nowrap text-[12px] font-medium text-neutral-700 hover:text-neutral-950"
                  >
                    查看编排
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-start justify-between gap-4 px-6 py-6 sm:flex-row sm:items-center">
            <div>
              <p className="text-[14px] font-medium text-neutral-950">
                尚未导入 Issue
              </p>
              <p className="mt-1 text-[13px] text-neutral-500">
                先在「业务仓库」扫描并登记 Issue 来源仓库，再输入平台、项目
                路径与 Issue 编号导入。
              </p>
            </div>
            <Link
              to="/repos"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-neutral-200 px-3 py-1.5 text-[12.5px] font-medium text-neutral-700 hover:bg-neutral-50"
            >
              扫描仓库
              <ArrowUpRightIcon size={14} />
            </Link>
          </div>
        )}
      </section>
      <section className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-5 py-4">
        <h2 className="text-[13px] font-medium text-amber-900">当前能力边界</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-amber-800">
          本阶段可读取三平台 Issue
          并登记跨平台目标仓库；PR/MR、CI、评论回写和代码合并会在后续平台适配阶段启用。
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
            aria-labelledby="import-issue-title"
            className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="import-issue-title"
                  className="text-[16px] font-semibold text-neutral-950"
                >
                  导入平台 Issue
                </h2>
                <p className="mt-1 text-[12.5px] text-neutral-500">
                  选择已登记的 Issue 仓库并导入单个 Issue。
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
              onSubmit={(event) => void importIssue(event)}
              className="mt-5 space-y-4"
            >
              <label className="block space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                来源平台
                <select
                  value={provider}
                  onChange={(event) => {
                    setProvider(event.target.value)
                    setProjectPath('')
                  }}
                  className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px]"
                >
                  {providers.map((item) => (
                    <option
                      key={item.provider}
                      value={item.provider}
                      disabled={!item.connected}
                    >
                      {item.name}
                      {item.connected
                        ? ''
                        : item.configured
                          ? ' · 未连接'
                          : ' · 未配置'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                Issue 仓库
                <select
                  required
                  value={projectPath}
                  onChange={(event) => setProjectPath(event.target.value)}
                  className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px]"
                >
                  <option value="">选择已登记仓库</option>
                  {availableRepos
                    .filter((repo) => repo.provider === provider)
                    .map((repo) => (
                      <option key={repo.id} value={repo.project_path}>
                        {repo.project_path}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                Issue 编号
                <input
                  required
                  min="1"
                  type="number"
                  value={iid}
                  onChange={(event) => setIid(event.target.value)}
                  placeholder="例如 101"
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[13px]"
                />
              </label>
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
                    busy || !selectedProvider?.connected || !projectPath
                  }
                  className="rounded-lg bg-neutral-950 px-3.5 py-2 text-[12.5px] font-medium text-white disabled:cursor-not-allowed disabled:bg-neutral-300"
                >
                  {busy ? '正在导入…' : '导入 Issue'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </PageContainer>
  )
}
