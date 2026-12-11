import { useRef, useState } from 'react'
import { ArrowClockwiseIcon, ArrowUpRightIcon } from '@phosphor-icons/react'
import { Button, Dialog, Field, Notice } from '../../../components/ui'
import { formatUpdatedAt, providerName, stateLabel } from '../../repos/model'
import type {
  RepositoryIssueCandidate,
  RepositoryIssueImportResult,
} from '../../repos/types'
import { registerRepositoryIssues, scanRepositoryIssues } from '../api'
import type { Provider, Repository } from '../types'

interface ImportIssueDialogProps {
  open: boolean
  providers: Provider[]
  repositories: Repository[]
  onClose: () => void
  onImported: (result: RepositoryIssueImportResult) => Promise<void> | void
}

export function ImportIssueDialog({
  open,
  providers,
  repositories,
  onClose,
  onImported,
}: ImportIssueDialogProps) {
  const [provider, setProvider] = useState('gitlab')
  const [repositoryId, setRepositoryId] = useState('')
  const [candidates, setCandidates] = useState<RepositoryIssueCandidate[]>([])
  const [selected, setSelected] = useState<Set<number>>(() => new Set())
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const scanSequence = useRef(0)

  const availableRepos = repositories.filter(
    (repo) =>
      (repo.purposes?.includes('issue') ?? repo.kind === 'issue') &&
      repo.provider === provider &&
      providers.find((item) => item.provider === repo.provider)?.connected,
  )
  const selectedProvider = providers.find((item) => item.provider === provider)
  const unimported = candidates.filter((candidate) => !candidate.imported)

  function clearScan() {
    scanSequence.current += 1
    setRepositoryId('')
    setCandidates([])
    setSelected(new Set())
    setPage(1)
    setHasMore(false)
    setScanning(false)
    setError('')
  }

  function close() {
    if (scanning || importing) return
    clearScan()
    onClose()
  }

  async function scan(nextPage = 1, targetRepositoryId = repositoryId) {
    if (!targetRepositoryId) {
      setError('请选择 Issue 仓库')
      return
    }
    const requestId = ++scanSequence.current
    setScanning(true)
    setError('')
    try {
      const result = await scanRepositoryIssues(targetRepositoryId, nextPage)
      if (requestId !== scanSequence.current) return
      setCandidates((current) =>
        nextPage === 1 ? result.items : [...current, ...result.items],
      )
      if (nextPage === 1) setSelected(new Set())
      setPage(result.page)
      setHasMore(result.has_more)
    } catch (reason) {
      if (requestId !== scanSequence.current) return
      if (nextPage === 1) {
        setCandidates([])
        setSelected(new Set())
      }
      setError(reason instanceof Error ? reason.message : '扫描仓库 Issue 失败')
    } finally {
      if (requestId === scanSequence.current) setScanning(false)
    }
  }

  function toggleIssue(number: number) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(number)) next.delete(number)
      else next.add(number)
      return next
    })
  }

  function selectAllUnimported() {
    setSelected(new Set(unimported.map((candidate) => candidate.number)))
  }

  async function importSelected() {
    if (!repositoryId || selected.size === 0) {
      setError('请至少选择一个待登记 Issue')
      return
    }
    setImporting(true)
    setError('')
    try {
      const result = await registerRepositoryIssues(
        repositoryId,
        Array.from(selected),
      )
      await onImported(result)
      clearScan()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '登记 Issue 失败')
    } finally {
      setImporting(false)
    }
  }

  return (
    <Dialog
      open={open}
      title="扫描并登记平台 Issue"
      description="选择已登记的 Issue 仓库，由后端扫描 Open Issue；勾选后批量登记到任务编排。"
      onClose={close}
      maxWidth="3xl"
    >
      <div className="mt-5 space-y-4">
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="来源平台">
            <select
              value={provider}
              onChange={(event) => {
                setProvider(event.target.value)
                clearScan()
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
          </Field>
          <Field label="Issue 仓库">
            <select
              value={repositoryId}
              onChange={(event) => {
                setRepositoryId(event.target.value)
                setCandidates([])
                setSelected(new Set())
                setPage(1)
                setHasMore(false)
                setError('')
              }}
              className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px]"
            >
              <option value="">选择已登记仓库</option>
              {availableRepos.map((repo) => (
                <option key={repo.id} value={repo.id}>
                  {repo.project_path}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {availableRepos.length === 0 ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-800">
            {providerName(provider)}
            暂无已登记且已连接的 Issue 仓库，请先在业务仓库页登记 Issue 来源。
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-neutral-100 py-3">
          <div className="text-[12px] text-neutral-500">
            {scanning
              ? '正在扫描 Open Issue…'
              : candidates.length
                ? `本页已加载 ${candidates.length} 个 Issue，已选择 ${selected.size} 个`
                : '尚未扫描'}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<ArrowClockwiseIcon size={13} />}
              disabled={
                !selectedProvider?.connected || !repositoryId || scanning
              }
              onClick={() => void scan(1)}
            >
              扫描 Issue
            </Button>
            {candidates.length ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={!unimported.length || importing}
                onClick={selectAllUnimported}
              >
                全选未登记
              </Button>
            ) : null}
          </div>
        </div>

        {candidates.length ? (
          <div className="max-h-80 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
            {candidates.map((candidate) => (
              <label
                key={candidate.number}
                className={`flex cursor-pointer items-start gap-3 px-4 py-3 ${candidate.imported ? 'cursor-not-allowed bg-neutral-50' : 'hover:bg-neutral-50'}`}
              >
                <input
                  type="checkbox"
                  aria-label={`选择 Issue #${candidate.number}`}
                  checked={candidate.imported || selected.has(candidate.number)}
                  disabled={candidate.imported || importing}
                  onChange={() => toggleIssue(candidate.number)}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-neutral-300"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="shrink-0 font-mono text-[11px] text-neutral-400">
                      #{candidate.number}
                    </span>
                    <span
                      title={candidate.title}
                      className="min-w-0 flex-1 truncate text-[13px] font-medium text-neutral-900"
                    >
                      {candidate.title}
                    </span>
                    {candidate.imported ? (
                      <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700">
                        已登记
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-500">
                    <span>{stateLabel(candidate.state)}</span>
                    <span>{candidate.author || '未知作者'}</span>
                    <span>更新于 {formatUpdatedAt(candidate.updated_at)}</span>
                  </span>
                  {candidate.labels?.length ? (
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {candidate.labels.map((label) => (
                        <span
                          key={label}
                          className="rounded-full border border-neutral-200 bg-[#FAFAFA] px-2 py-0.5 text-[10.5px] text-neutral-600"
                        >
                          {label}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </span>
                {candidate.web_url ? (
                  <a
                    href={candidate.web_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`打开 Issue #${candidate.number}`}
                    className="mt-0.5 shrink-0 text-neutral-400 hover:text-neutral-800"
                  >
                    <ArrowUpRightIcon size={15} />
                  </a>
                ) : null}
              </label>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {hasMore ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={scanning || importing}
                onClick={() => void scan(page + 1)}
              >
                {scanning ? '加载中…' : '加载更多'}
              </Button>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={close}
              disabled={scanning || importing}
            >
              取消
            </Button>
            <Button
              disabled={!selected.size || scanning || importing}
              onClick={() => void importSelected()}
            >
              {importing ? '正在登记…' : `登记选中 (${selected.size})`}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
