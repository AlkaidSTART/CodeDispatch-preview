import { useEffect, useRef, useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { PageContainer } from '../../components/layout/PageContainer'
import { Button, Dialog, Notice } from '../../components/ui'
import {
  deleteRepository,
  fetchRepositoryCandidates,
  fetchRepositoryPageData,
  registerRepositories,
} from './api'
import { RepositoryList } from './components/RepositoryList'
import { RepositoryScanDialog } from './components/RepositoryScanDialog'
import { DEFAULT_PURPOSES, providerName } from './model'
import type { CandidateRow, Provider, Purpose, Repository } from './types'

export function ReposPage() {
  const initialSearch = new URLSearchParams(window.location.search)
  const requestedScan = initialSearch.get('scan') ?? ''
  const connectedProvider = initialSearch.get('connected') ?? ''
  const [providers, setProviders] = useState<Provider[]>([])
  const [repos, setRepos] = useState<Repository[]>([])
  const [scanOpen, setScanOpen] = useState(false)
  const [scanProvider, setScanProvider] = useState(requestedScan || 'gitlab')
  const [candidates, setCandidates] = useState<CandidateRow[]>([])
  const [scanning, setScanning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [repositoryToDelete, setRepositoryToDelete] =
    useState<Repository | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(
    connectedProvider
      ? `${providerName(connectedProvider)} 已连接，正在扫描可访问仓库…`
      : '',
  )
  const autoScanStarted = useRef(false)
  const scanSequence = useRef(0)

  async function load() {
    const data = await fetchRepositoryPageData()
    setProviders(data.providers)
    setRepos(data.repos)
  }

  async function scanRepositories(provider = scanProvider) {
    const requestID = ++scanSequence.current
    setScanOpen(true)
    setScanning(true)
    setError('')
    try {
      const items = (await fetchRepositoryCandidates(provider)).map((item) => ({
        ...item,
        purposes: item.purposes.length ? item.purposes : DEFAULT_PURPOSES,
        selected: !item.registered,
      }))
      if (requestID !== scanSequence.current) return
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
    void fetchRepositoryPageData()
      .then((data) => {
        if (!active) return
        setProviders(data.providers)
        setRepos(data.repos)
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : '加载平台仓库失败',
          )
        }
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
      const result = await registerRepositories(scanProvider, selected)
      setScanOpen(false)
      setCandidates([])
      setNotice(
        `仓库已保存：新增 ${result.created} 个，更新 ${result.updated} 个`,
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

  function requestRepositoryDelete(repository: Repository) {
    setRepositoryToDelete(repository)
    setDeleteError('')
  }

  function closeDeleteDialog() {
    if (deleting) return
    setRepositoryToDelete(null)
    setDeleteError('')
  }

  async function confirmRepositoryDelete() {
    if (!repositoryToDelete) return
    setDeleting(true)
    setError('')
    setDeleteError('')
    try {
      await deleteRepository(repositoryToDelete.id)
      setRepos((current) =>
        current.filter((repository) => repository.id !== repositoryToDelete.id),
      )
      setError('')
      setNotice(`已删除仓库登记：${repositoryToDelete.name}`)
      setRepositoryToDelete(null)
    } catch (reason) {
      setDeleteError(
        reason instanceof Error ? reason.message : '删除仓库登记失败',
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <PageContainer
      title="业务仓库"
      badge="GitLab · GitHub · Gitee"
      description="连接代码平台后自动扫描当前账号可访问的仓库；预览并批量登记后，同一仓库可同时作为 Issue 来源和 Agent 目标。"
      actions={
        <Button
          size="lg"
          leadingIcon={<ArrowsClockwiseIcon size={14} />}
          onClick={openScan}
        >
          扫描仓库
        </Button>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice && !error ? <Notice tone="success">{notice}</Notice> : null}

      <RepositoryList repositories={repos} onDelete={requestRepositoryDelete} />
      <RepositoryScanDialog
        open={scanOpen}
        providers={providers}
        scanProvider={scanProvider}
        candidates={candidates}
        scanning={scanning}
        saving={saving}
        onClose={() => setScanOpen(false)}
        onProviderChange={(provider) => {
          setScanProvider(provider)
          void scanRepositories(provider)
        }}
        onRescan={() => void scanRepositories(scanProvider)}
        onToggleCandidate={toggleCandidate}
        onTogglePurpose={toggleCandidatePurpose}
        onSelectUnregistered={selectUnregistered}
        onClearSelection={clearSelection}
        onRegister={() => void registerSelected()}
      />
      <Dialog
        open={repositoryToDelete !== null}
        title="删除仓库登记？"
        description={
          repositoryToDelete
            ? `确认删除“${repositoryToDelete.name}”的登记？已有 Issue、任务与历史运行数据会保留。`
            : ''
        }
        onClose={closeDeleteDialog}
      >
        <div className="mt-5 space-y-4">
          {deleteError ? <Notice tone="error">{deleteError}</Notice> : null}
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={closeDeleteDialog}
              disabled={deleting}
            >
              取消
            </Button>
            <button
              type="button"
              onClick={() => void confirmRepositoryDelete()}
              disabled={deleting}
              className="inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-red-600 px-3.5 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-300"
            >
              {deleting ? '删除中…' : '确认删除'}
            </button>
          </div>
        </div>
      </Dialog>
    </PageContainer>
  )
}
