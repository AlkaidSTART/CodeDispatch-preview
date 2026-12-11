import { useEffect, useRef } from 'react'
import { PlusIcon } from '@phosphor-icons/react'
import { useResetStoreOnUnmount } from '../../lib/useResetStoreOnUnmount'
import { PageContainer } from '../../components/layout/PageContainer'
import { Button, Notice } from '../../components/ui'
import type { RepositoryIssueImportResult } from '../repos/types'
import { fetchIssuesPageData, refreshIssueStates } from './api'
import { ImportIssueDialog } from './components/ImportIssueDialog'
import { IssueList } from './components/IssueList'
import { useIssuesStore } from './state/issuesStore'
import { getPlanStatusTone } from './theme'

const STATUS_TABS: readonly { label: string; status?: string }[] = [
  { label: '全部' },
  { label: '待拆分', status: 'DRAFT' },
  { label: '待确认拆分', status: 'PENDING_APPROVAL' },
  { label: '执行中', status: 'RUNNING' },
  { label: '部分合并', status: 'PARTIAL_MERGED' },
  { label: '已完成', status: 'COMPLETED' },
]

export function IssuesPage() {
  const issues = useIssuesStore((state) => state.issues)
  const repos = useIssuesStore((state) => state.repos)
  const providers = useIssuesStore((state) => state.providers)
  const open = useIssuesStore((state) => state.importOpen)
  const error = useIssuesStore((state) => state.error)
  const notice = useIssuesStore((state) => state.notice)
  const setPageData = useIssuesStore((state) => state.setPageData)
  const setImportOpen = useIssuesStore((state) => state.setImportOpen)
  const setError = useIssuesStore((state) => state.setError)
  const setNotice = useIssuesStore((state) => state.setNotice)
  const reset = useIssuesStore((state) => state.reset)
  const activeRef = useResetStoreOnUnmount(reset)
  const sourceRefreshStarted = useRef(false)

  async function load() {
    const data = await fetchIssuesPageData()
    if (!activeRef.current) return
    setPageData(data)
  }

  useEffect(() => {
    let active = true
    void fetchIssuesPageData()
      .then((data) => {
        if (!active) return
        setPageData(data)
        if (sourceRefreshStarted.current) return
        sourceRefreshStarted.current = true
        void refreshIssueStates()
          .then(async (result) => {
            if (!active || result.checked === 0) return
            if (result.updated > 0) {
              const refreshed = await fetchIssuesPageData()
              if (!active) return
              setPageData(refreshed)
            }
            setNotice(
              result.failed > 0
                ? `来源状态刷新完成：更新 ${result.updated} 个，失败 ${result.failed} 个`
                : `来源状态已同步：更新 ${result.updated} 个`,
            )
          })
          .catch(() => {
            if (active) setNotice('来源状态将在后台继续同步')
          })
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : '加载任务数据失败',
          )
        }
      })
    return () => {
      active = false
    }
  }, [setError, setNotice, setPageData])

  async function handleImported(result: RepositoryIssueImportResult) {
    setImportOpen(false)
    setError('')
    setNotice(
      `Issue 登记完成：新增 ${result.created} 个，更新 ${result.updated} 个`,
    )
    try {
      await load()
    } catch {
      setError('Issue 已登记，但刷新任务列表失败，请稍后重新加载')
    }
  }

  return (
    <PageContainer
      title="任务编排"
      badge="GitLab · GitHub · Gitee"
      description="从 GitLab、GitHub 或 Gitee 扫描并登记 Issue，整理拆分草案并独立选择跨平台目标仓库。保存草案不会派发 Agent。"
      actions={
        <Button
          size="lg"
          leadingIcon={<PlusIcon size={14} weight="bold" />}
          onClick={() => setImportOpen(true)}
        >
          导入 Issue
        </Button>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice && !error ? <Notice tone="success">{notice}</Notice> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_TABS.map((tab, index) => {
          const tone = tab.status ? getPlanStatusTone(tab.status) : null
          return (
            <span
              key={tab.label}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] ${
                index === 0
                  ? 'bg-neutral-900 font-medium text-white'
                  : `border font-medium ${tone?.badge ?? 'border-neutral-200/80 bg-white text-neutral-600'}`
              }`}
            >
              {tone ? (
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${tone.dot}`}
                />
              ) : null}
              {tab.label}
            </span>
          )
        })}
      </div>
      <IssueList issues={issues} />
      <ImportIssueDialog
        open={open}
        providers={providers}
        repositories={repos}
        onClose={() => setImportOpen(false)}
        onImported={handleImported}
      />
    </PageContainer>
  )
}
