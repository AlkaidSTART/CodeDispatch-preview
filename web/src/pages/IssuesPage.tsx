import { Link } from '@tanstack/react-router'
import { ArrowUpRightIcon, PlusIcon } from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

const STATUS_TABS = [
  '全部',
  '待拆分',
  '待确认拆分',
  '执行中',
  '部分合并',
  '已完成',
]

export function IssuesPage() {
  return (
    <PageContainer
      title="任务编排"
      badge="Issue Plans"
      description="从 GitLab Issue 仓库导入需求，管理跨仓库拆解计划、执行进度与母 Issue 自动闭环。"
      actions={
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 py-2 text-[13px] font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors hover:bg-neutral-800"
        >
          <PlusIcon size={14} weight="bold" />
          <span>导入 Issue</span>
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_TABS.map((label, index) => (
          <span
            key={label}
            className={`rounded-full px-3 py-1 text-[12.5px] transition-colors ${
              index === 0
                ? 'bg-neutral-900 font-medium text-white'
                : 'border border-neutral-200/80 bg-white text-neutral-600'
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
        <div className="border-b border-neutral-100 bg-[#FAFAFA] px-6 py-3 text-[12px] font-medium text-neutral-500">
          母 Issue 列表
        </div>
        <div className="flex flex-col items-start justify-between gap-4 px-6 py-6 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-[14px] font-medium text-neutral-950">
              暂未同步 GitLab Issue 数据
            </p>
            <p className="text-[13px] text-neutral-500">
              完成 GitLab 实例与 Issue
              仓库配置后，可手动导入或通过标签自动同步。
            </p>
          </div>
          <Link
            to="/issues/$issueId"
            params={{ issueId: '101' }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-neutral-200/90 bg-white px-3 py-1.5 text-[12.5px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-950"
          >
            <span>预览详情页骨架</span>
            <ArrowUpRightIcon size={14} weight="regular" />
          </Link>
        </div>
      </section>
    </PageContainer>
  )
}
