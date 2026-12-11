import { useEffect, useRef, useState } from 'react'
import {
  ArrowsClockwiseIcon,
  ArrowUpRightIcon,
  CheckIcon,
  GitBranchIcon,
  XIcon,
} from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

const API_BASE = ''
type Purpose = 'issue' | 'business'
type Provider = {
  provider: string
  name: string
  connected: boolean
  configured: boolean
}
type Repo = {
  id: string
  provider: string
  kind?: Purpose
  purposes?: Purpose[]
  project_path: string
  name: string
  web_url: string
  default_branch: string
  description: string
  tech_stack: string[]
}
type Candidate = {
  provider: string
  provider_project_id: string
  project_path: string
  name: string
  web_url: string
  clone_url: string
  default_branch: string
  description: string
  registered: boolean
  purposes: Purpose[]
}
type CandidateRow = Candidate & { selected: boolean }
type Envelope<T> = { data?: T; message?: string }
type BatchResult = { created: number; updated: number }

const DEFAULT_PURPOSES: Purpose[] = ['issue', 'business']

function repositoryPurposes(repo: Repo): Purpose[] {
  if (repo.purposes?.length) return repo.purposes
  if (repo.kind === 'issue' || repo.kind === 'business') return [repo.kind]
  return DEFAULT_PURPOSES
}

function providerName(provider: string) {
  if (provider === 'gitlab') return 'GitLab'
  if (provider === 'github') return 'GitHub'
  if (provider === 'gitee') return 'Gitee'
  return '代码平台'
}

function purposeLabel(purpose: Purpose) {
  return purpose === 'issue' ? 'Issue 来源' : 'Agent 目标'
}

export function ReposPage() {
  const initialSearch = new URLSearchParams(window.location.search)
  const requestedScan = initialSearch.get('scan') ?? ''
  const connectedProvider = initialSearch.get('connected') ?? ''
  const [providers, setProviders] = useState<Provider[]>([])
  const [repos, setRepos] = useState<Repo[]>([])
  const [scanOpen, setScanOpen] = useState(false)
  const [scanProvider, setScanProvider] = useState(requestedScan || 'gitlab')
  const [candidates, setCandidates] = useState<CandidateRow[]>([])
  const [scanning, setScanning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(
    connectedProvider
      ? `${providerName(connectedProvider)} 已连接，正在扫描可访问仓库…`
      : '',
  )
  const autoScanStarted = useRef(false)
  const scanSequence = useRef(0)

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

  async function scanRepositories(provider = scanProvider) {
    const requestID = ++scanSequence.current
    setScanOpen(true)
    setScanning(true)
    setError('')
    try {
      const response = await fetch(
        `${API_BASE}/api/v1/repos/candidates?provider=${encodeURIComponent(provider)}`,
        { credentials: 'include' },
      )
      const payload = (await response.json()) as Envelope<{
        items: Candidate[]
      }>
      if (!response.ok) throw new Error(payload.message ?? '扫描平台仓库失败')
      if (requestID !== scanSequence.current) return
      const items = (payload.data?.items ?? []).map((item) => ({
        ...item,
        purposes: item.purposes.length ? item.purposes : DEFAULT_PURPOSES,
        selected: !item.registered,
      }))
      setCandidates(items)
      const unregistered = items.filter((item) => !item.registered).length
      setNotice(
        `${providerName(provider)} 扫描完成：共 ${items.length} 个仓库，${unregistered} 个待登记`,
      )
    } catch (reason) {
      if (requestID !== scanSequence.current) return
      setCandidates([])
      setError(reason instanceof Error ? reason.message : '扫描平台仓库失败')
    } finally {
      if (requestID === scanSequence.current) setScanning(false)
    }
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

  useEffect(() => {
    if (!requestedScan || providers.length === 0 || autoScanStarted.current)
      return
    const requested = providers.find((item) => item.provider === requestedScan)
    autoScanStarted.current = true
    if (!requested?.connected) {
      void Promise.resolve().then(() =>
        setError(`${providerName(requestedScan)} 尚未连接，请先完成平台授权`),
      )
      return
    }
    void Promise.resolve().then(() => scanRepositories(requestedScan))
  }, [providers, requestedScan])

  async function registerSelected() {
    const selected = candidates.filter((candidate) => candidate.selected)
    if (!selected.length) {
      setError('请至少选择一个仓库')
      return
    }
    if (selected.some((candidate) => candidate.purposes.length === 0)) {
      setError('每个选中的仓库至少保留一种用途')
      return
    }
    setSaving(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE}/api/v1/repos/batch`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: scanProvider,
          repositories: selected.map((candidate) => ({
            project_path: candidate.project_path,
            purposes: candidate.purposes,
          })),
        }),
      })
      const payload = (await response.json()) as Envelope<BatchResult>
      if (!response.ok) throw new Error(payload.message ?? '批量登记仓库失败')
      const result = payload.data
      setScanOpen(false)
      setCandidates([])
      setNotice(
        `仓库已保存：新增 ${result?.created ?? 0} 个，更新 ${result?.updated ?? 0} 个`,
      )
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '批量登记仓库失败')
    } finally {
      setSaving(false)
    }
  }

  function openScan() {
    const connected = providers.filter((item) => item.connected)
    if (!connected.length) {
      setError('请先在系统设置中连接至少一个代码平台')
      return
    }
    const target = connected.some((item) => item.provider === scanProvider)
      ? scanProvider
      : connected[0].provider
    setScanProvider(target)
    void scanRepositories(target)
  }

  function toggleCandidate(path: string) {
    setCandidates((current) =>
      current.map((candidate) =>
        candidate.project_path === path
          ? { ...candidate, selected: !candidate.selected }
          : candidate,
      ),
    )
  }

  function toggleCandidatePurpose(path: string, purpose: Purpose) {
    setCandidates((current) =>
      current.map((candidate) => {
        if (candidate.project_path !== path) return candidate
        const selected = candidate.purposes.includes(purpose)
        if (selected && candidate.purposes.length === 1) return candidate
        return {
          ...candidate,
          purposes: selected
            ? candidate.purposes.filter((item) => item !== purpose)
            : [...candidate.purposes, purpose].sort(
                (a, b) =>
                  DEFAULT_PURPOSES.indexOf(a) - DEFAULT_PURPOSES.indexOf(b),
              ),
        }
      }),
    )
  }

  function selectUnregistered() {
    setCandidates((current) =>
      current.map((candidate) =>
        candidate.registered ? candidate : { ...candidate, selected: true },
      ),
    )
  }

  function clearSelection() {
    setCandidates((current) =>
      current.map((candidate) => ({ ...candidate, selected: false })),
    )
  }

  const selectedCount = candidates.filter(
    (candidate) => candidate.selected,
  ).length
  const registeredCount = candidates.filter(
    (candidate) => candidate.registered,
  ).length
  const selectedProvider = providers.find(
    (item) => item.provider === scanProvider,
  )

  return (
    <PageContainer
      title="业务仓库"
      badge="GitLab · GitHub · Gitee"
      description="连接代码平台后自动扫描当前账号可访问的仓库；预览并批量登记后，同一仓库可同时作为 Issue 来源和 Agent 目标。"
      actions={
        <button
          type="button"
          onClick={openScan}
          className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-neutral-800"
        >
          <ArrowsClockwiseIcon size={14} />
          <span>扫描仓库</span>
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
      {notice && !error ? (
        <p
          role="status"
          className="break-words rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-700"
        >
          {notice}
        </p>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-100 bg-[#FAFAFA] px-5 py-3 text-[12px] font-medium text-neutral-600">
          <span>
            已登记仓库{' '}
            <span className="ml-1 text-neutral-400">{repos.length}</span>
          </span>
          <span className="text-[11.5px] font-normal text-neutral-400">
            重新扫描可更新仓库元数据与用途
          </span>
        </div>
        {repos.length ? (
          <div className="divide-y divide-neutral-100">
            {repos.map((repo) => (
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
                      <span className="shrink-0 whitespace-nowrap rounded-md border border-neutral-200 px-1.5 py-0.5 text-[10.5px] text-neutral-500">
                        {providerName(repo.provider)}
                      </span>
                      {repositoryPurposes(repo).map((purpose) => (
                        <span
                          key={purpose}
                          className="shrink-0 whitespace-nowrap rounded-md border border-neutral-200 bg-[#FAFAFA] px-1.5 py-0.5 text-[10.5px] text-neutral-500"
                        >
                          {purposeLabel(purpose)}
                        </span>
                      ))}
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
            尚未登记仓库。连接平台后点击“扫描仓库”开始自动发现。
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-neutral-200/80 bg-white px-5 py-4">
        <h2 className="text-[13px] font-medium text-neutral-900">跨平台路由</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">
          来源 Issue 与目标仓库独立选择。例如 GitHub Issue 可拆解到 GitLab 或
          Gitee 代码仓库；当前阶段保存路由与仓库上下文，Agent 写入、PR/MR、CI
          和合并适配在后续阶段启用。
        </p>
      </section>

      {scanOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-neutral-950/25 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setScanOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="scan-repo-title"
            className="max-h-[calc(100vh-2rem)] w-full max-w-3xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="scan-repo-title"
                  className="text-[16px] font-semibold text-neutral-950"
                >
                  扫描平台仓库
                </h2>
                <p className="mt-1 text-[12.5px] text-neutral-500">
                  已登记仓库默认不勾选；选择后可更新元数据和用途。
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setScanOpen(false)}
                className="shrink-0 rounded-md p-1 text-neutral-400 hover:bg-neutral-100"
              >
                <XIcon size={17} />
              </button>
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="block min-w-0 flex-1 space-y-1.5 text-[12.5px] font-medium text-neutral-700">
                扫描平台
                <select
                  value={scanProvider}
                  onChange={(event) => {
                    const provider = event.target.value
                    setScanProvider(provider)
                    void scanRepositories(provider)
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
                      {item.connected ? '' : ' · 未连接'}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={scanning || !selectedProvider?.connected}
                onClick={() => void scanRepositories(scanProvider)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-200 px-3.5 py-2 text-[12.5px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-300"
              >
                <ArrowsClockwiseIcon size={14} />
                {scanning ? '正在扫描…' : '重新扫描'}
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAFAFA] px-3.5 py-2.5 text-[12px] text-neutral-500">
              <span>
                共 {candidates.length} 个仓库 · 已登记 {registeredCount} 个 ·
                已选 {selectedCount} 个
              </span>
              <span className="flex gap-3">
                <button
                  type="button"
                  onClick={selectUnregistered}
                  className="font-medium text-neutral-700 hover:text-neutral-950"
                >
                  全选未登记
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="font-medium text-neutral-700 hover:text-neutral-950"
                >
                  清空选择
                </button>
              </span>
            </div>

            <div className="mt-3 max-h-[45vh] overflow-y-auto rounded-xl border border-neutral-200">
              {scanning ? (
                <p className="px-4 py-10 text-center text-[12.5px] text-neutral-500">
                  正在分页读取平台仓库…
                </p>
              ) : candidates.length ? (
                <div className="divide-y divide-neutral-100">
                  {candidates.map((candidate) => (
                    <div
                      key={candidate.provider_project_id}
                      className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={candidate.selected}
                          onChange={() =>
                            toggleCandidate(candidate.project_path)
                          }
                          aria-label={`选择 ${candidate.name}`}
                          className="mt-1 h-4 w-4 shrink-0 rounded border-neutral-300 accent-neutral-950"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="min-w-0 truncate text-[13px] font-medium text-neutral-900">
                              {candidate.name}
                            </span>
                            {candidate.registered ? (
                              <span className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10.5px] text-emerald-700">
                                已登记
                              </span>
                            ) : null}
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-[11px] text-neutral-500">
                            {candidate.project_path}
                            {candidate.default_branch
                              ? ` · ${candidate.default_branch}`
                              : ''}
                          </span>
                          {candidate.description ? (
                            <span className="mt-0.5 block truncate text-[11.5px] text-neutral-400">
                              {candidate.description}
                            </span>
                          ) : null}
                        </span>
                      </label>
                      <div className="flex shrink-0 flex-wrap gap-2 pl-7 sm:justify-end sm:pl-0">
                        {DEFAULT_PURPOSES.map((purpose) => {
                          const checked = candidate.purposes.includes(purpose)
                          return (
                            <label
                              key={purpose}
                              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 text-[11px] text-neutral-600"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={
                                  !candidate.selected ||
                                  (checked && candidate.purposes.length === 1)
                                }
                                onChange={() =>
                                  toggleCandidatePurpose(
                                    candidate.project_path,
                                    purpose,
                                  )
                                }
                                aria-label={`${candidate.name} ${purposeLabel(purpose)}`}
                                className="h-3.5 w-3.5 rounded border-neutral-300 accent-neutral-950"
                              />
                              {purposeLabel(purpose)}
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="px-4 py-10 text-center text-[12.5px] text-neutral-500">
                  当前平台没有可扫描仓库。
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setScanOpen(false)}
                className="rounded-lg border border-neutral-200 px-3.5 py-2 text-[12.5px] font-medium text-neutral-700"
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving || scanning || selectedCount === 0}
                onClick={() => void registerSelected()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 py-2 text-[12.5px] font-medium text-white disabled:cursor-not-allowed disabled:bg-neutral-300"
              >
                <CheckIcon size={14} weight="bold" />
                {saving ? '正在保存…' : `登记选中（${selectedCount}）`}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </PageContainer>
  )
}
