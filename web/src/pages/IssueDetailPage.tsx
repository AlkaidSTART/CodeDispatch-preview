import { Link, useParams } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

export function IssueDetailPage() {
  const { issueId } = useParams({ from: '/_app/issues/$issueId' })

  return (
    <PageContainer
      title={`Issue #${issueId}`}
      badge="编排详情"
      description="集中承载母 Issue 上下文、人工卡口①拆分编辑器、子任务执行追踪与人工卡口②跨仓库聚合审查。"
      actions={
        <Link
          to="/issues"
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-[13px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-950"
        >
          <ArrowLeftIcon size={14} weight="regular" />
          <span>返回任务编排</span>
        </Link>
      }
    >
      <div className="grid gap-5 md:grid-cols-3">
        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 md:col-span-2">
          <h2 className="text-[14px] font-medium text-neutral-950">
            子任务拆解与 MR 聚合视图
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-neutral-500">
            此处将在后续迭代中展示每个子任务的目标仓库、Prompt 编辑、CI 状态与
            MR Diff 审查入口。
          </p>
        </section>

        <aside className="rounded-2xl border border-neutral-200/80 bg-[#FAFAFA]/70 p-6">
          <h2 className="text-[14px] font-medium text-neutral-950">
            母 Issue 元信息
          </h2>
          <dl className="mt-4 space-y-3 text-[13px]">
            <div className="flex items-center justify-between">
              <dt className="text-neutral-500">编号</dt>
              <dd className="font-mono text-neutral-900">#{issueId}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-neutral-500">当前状态</dt>
              <dd className="text-neutral-700">DRAFT</dd>
            </div>
          </dl>
        </aside>
      </div>
    </PageContainer>
  )
}
