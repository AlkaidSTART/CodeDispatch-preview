import { useEffect, useRef, useState } from 'react'
import { PlusIcon } from '@phosphor-icons/react'
import { PageContainer } from '../../components/layout/PageContainer'
import { Button, Notice } from '../../components/ui'
import type { RepositoryIssueImportResult } from '../repos/types'
import { fetchIssuesPageData, refreshIssueStates } from './api'
import { ImportIssueDialog } from './components/ImportIssueDialog'
import { IssueList } from './components/IssueList'
import type { Issue, Provider, Repository } from './types'

const STATUS_TABS = [
  '全部',
  '待拆分',
  '待确认拆分',
  '执行中',
  '部分合并',
  '已完成',
]

export function IssuesPage() {
  const [issues, setIssues] = useState<Issue[]>([])
  const [repos, setRepos] = useState<Repository[]>([])
  const [providers, setProviders] = useState<Provider[]>([])
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const sourceRefreshStarted = useRef(false)

  async function load() {
    const data = await fetchIssuesPageData()
    setIssues(data.issues)
    setRepos(data.repos)
    setProviders(data.providers)
  }

  useEffect(() => {
    let active = true
    void fetchIssuesPageData()
      .then((data) => {
        if (!active) return
        setIssues(data.issues)
        setRepos(data.repos)
        setProviders(data.providers)
        if (sourceRefreshStarted.current) return
        sourceRefreshStarted.current = true
        void refreshIssueStates()
          .then(async (result) => {
            if (!active || result.checked === 0) return
            if (result.updated > 0) {
              const refreshed = await fetchIssuesPageData()
              if (!active) return
              setIssues(refreshed.issues)
              setRepos(refreshed.repos)
              setProviders(refreshed.providers)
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
  }, [])

  async function handleImported(result: RepositoryIssueImportResult) {
    setOpen(false)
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
          onClick={() => setOpen(true)}
        >
          导入 Issue
        </Button>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice && !error ? <Notice tone="success">{notice}</Notice> : null}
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
      <IssueList issues={issues} />
      <section className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-5 py-4">
        <h2 className="text-[13px] font-medium text-amber-900">当前能力边界</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-amber-800">
          本阶段可读取三平台 Issue
          并登记跨平台目标仓库；PR/MR、CI、评论回写和代码合并会在后续平台适配阶段启用。
        </p>
      </section>
      <ImportIssueDialog
        open={open}
        providers={providers}
        repositories={repos}
        onClose={() => setOpen(false)}
        onImported={handleImported}
      />
    </PageContainer>
  )
}
