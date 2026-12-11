import { Link } from '@tanstack/react-router'
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  ChatCircleTextIcon,
  GitBranchIcon,
} from '@phosphor-icons/react'
import { Button, Drawer, MarkdownContent, Notice } from './ui'

export interface SourceComment {
  id: string
  author: string
  body: string
  created_at: string
  updated_at: string
}

export interface SourceDetailData {
  number: number
  title: string
  body: string
  state: string
  author: string
  labels: string[]
  web_url: string
  created_at: string
  updated_at: string
  comments: SourceComment[]
  imported?: boolean
  issue_plan_id?: string
  live_sync_failed?: boolean
  source_branch?: string
  target_branch?: string
  draft?: boolean
}

interface SourceDetailDrawerProps {
  open: boolean
  kind: 'issue' | 'pull'
  loading: boolean
  error?: string
  detail: SourceDetailData | null
  importing?: boolean
  showPlanAction?: boolean
  onImport?: () => void
  onClose: () => void
}

function formatDateTime(value?: string): string {
  if (!value) return '未知时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime()) || date.getFullYear() <= 1) return '未知时间'
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatState(state?: string): string {
  const normalized = (state ?? '').toLowerCase()
  if (normalized === 'open' || normalized === 'opened') return '开放'
  if (normalized === 'closed') return '已关闭'
  if (normalized === 'merged') return '已合并'
  return state || '未知'
}

function stateBadgeClass(state?: string): string {
  const normalized = (state ?? '').toLowerCase()
  if (normalized === 'open' || normalized === 'opened') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
  }
  if (normalized === 'merged') {
    return 'bg-purple-50 text-purple-700 border-purple-200/80'
  }
  return 'bg-neutral-100 text-neutral-600 border-neutral-200/80'
}

export function SourceDetailDrawer({
  open,
  kind,
  loading,
  error,
  detail,
  importing = false,
  showPlanAction = true,
  onImport,
  onClose,
}: SourceDetailDrawerProps) {
  const typeLabel = kind === 'issue' ? 'Issue' : 'PR/MR'
  const drawerTitle = detail
    ? `#${detail.number} ${detail.title}`
    : `加载 ${typeLabel} 详情…`

  const subtitle = detail ? (
    <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-neutral-500">
      <span
        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${stateBadgeClass(detail.state)}`}
      >
        {formatState(detail.state)}
      </span>
      {detail.draft ? (
        <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
          草稿
        </span>
      ) : null}
      <span>{detail.author || '未知作者'}</span>
      <span>· 更新于 {formatDateTime(detail.updated_at)}</span>
    </div>
  ) : null

  const headerActions = detail?.web_url ? (
    <a
      href={detail.web_url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2.5 py-1 text-[11.5px] font-medium text-neutral-500 transition-colors hover:bg-neutral-50 hover:text-neutral-900"
    >
      原平台打开
      <ArrowUpRightIcon size={13} />
    </a>
  ) : null

  const footer =
    kind === 'issue' && detail && showPlanAction ? (
      <>
        <span className="text-[12px] text-neutral-500">
          {detail.imported
            ? '该 Issue 已登记到平台编排队列'
            : '登记后可在平台内拆分波次并管理执行计划'}
        </span>
        <div className="flex items-center gap-2">
          {detail.imported && detail.issue_plan_id ? (
            <Link
              to="/issues/$issueId"
              params={{ issueId: detail.issue_plan_id }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-neutral-800"
            >
              进入编排
              <ArrowRightIcon size={14} />
            </Link>
          ) : detail.imported ? (
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-medium text-emerald-700">
              已登记
            </span>
          ) : onImport ? (
            <Button size="sm" disabled={importing} onClick={onImport}>
              {importing ? '登记中…' : '登记到编排'}
            </Button>
          ) : null}
        </div>
      </>
    ) : undefined

  return (
    <Drawer
      open={open}
      title={drawerTitle}
      subtitle={subtitle}
      headerActions={headerActions}
      footer={footer}
      onClose={onClose}
    >
      {error ? <Notice tone="error">{error}</Notice> : null}

      {loading ? (
        <div className="space-y-3 py-4">
          <div className="h-4 w-1/3 animate-pulse rounded bg-neutral-100" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-neutral-100" />
          <div className="h-16 w-full animate-pulse rounded-xl bg-neutral-100" />
        </div>
      ) : detail ? (
        <div className="space-y-5">
          {detail.live_sync_failed ? (
            <Notice tone="info">
              当前展示为平台内缓存的 Issue 正文，暂未能从远端平台同步最新评论。
            </Notice>
          ) : null}

          {kind === 'pull' && (detail.source_branch || detail.target_branch) ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200/80 bg-[#FAFAFA] px-3.5 py-2.5 text-[12px] text-neutral-600">
              <GitBranchIcon size={15} className="shrink-0 text-neutral-400" />
              <span className="rounded bg-white px-2 py-0.5 font-mono text-[11.5px] text-neutral-800 ring-1 ring-neutral-200">
                {detail.source_branch || '未知来源分支'}
              </span>
              <ArrowRightIcon size={13} className="shrink-0 text-neutral-400" />
              <span className="rounded bg-white px-2 py-0.5 font-mono text-[11.5px] text-neutral-800 ring-1 ring-neutral-200">
                {detail.target_branch || '未知目标分支'}
              </span>
            </div>
          ) : null}

          {detail.labels?.length ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {detail.labels.map((label) => (
                <span
                  key={label}
                  className="rounded-md border border-neutral-200 bg-[#FAFAFA] px-2 py-0.5 text-[11.5px] font-medium text-neutral-600"
                >
                  {label}
                </span>
              ))}
            </div>
          ) : null}

          <section className="rounded-2xl border border-neutral-200/80 bg-white p-5">
            <MarkdownContent content={detail.body} />
          </section>

          <section className="space-y-3">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-neutral-700">
              <ChatCircleTextIcon size={15} className="text-neutral-400" />
              <span>评论</span>
              <span className="font-normal text-neutral-400">
                ({detail.comments?.length ?? 0})
              </span>
            </div>
            {detail.comments?.length ? (
              <div className="space-y-3">
                {detail.comments.map((comment, index) => (
                  <article
                    key={comment.id || `${comment.author}-${index}`}
                    className="rounded-xl border border-neutral-200/80 bg-[#FAFAFA]/60 p-4"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2 text-[11.5px] text-neutral-500">
                      <span className="font-medium text-neutral-800">
                        {comment.author || '未知用户'}
                      </span>
                      <span>
                        {formatDateTime(
                          comment.updated_at || comment.created_at,
                        )}
                      </span>
                    </div>
                    <MarkdownContent
                      content={comment.body}
                      emptyText="（空评论）"
                    />
                  </article>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-neutral-200 px-4 py-5 text-center text-[12.5px] text-neutral-400">
                暂无评论
              </p>
            )}
          </section>
        </div>
      ) : null}
    </Drawer>
  )
}
