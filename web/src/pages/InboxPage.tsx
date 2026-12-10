import { Link } from '@tanstack/react-router'
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ListChecksIcon,
} from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

export function InboxPage() {
  return (
    <PageContainer
      title="待办中心"
      badge="多平台 MVP"
      description="查看刚导入的 GitLab、GitHub 或 Gitee Issue，并编辑、保存跨平台拆分草案。"
      actions={
        <Link
          to="/issues"
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-[13px] font-medium text-neutral-800 transition-colors hover:bg-neutral-50 hover:text-neutral-950"
        >
          <span>查看 Issue</span>
          <ArrowRightIcon size={14} weight="regular" />
        </Link>
      }
    >
      <section className="rounded-2xl border border-neutral-200/80 bg-white p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200/80 bg-[#FAFAFA] text-neutral-700">
            <ListChecksIcon size={19} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-medium text-neutral-950">
              当前可处理：拆分草案
            </h2>
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-neutral-500">
              导入 Issue
              后可以添加子任务、分配到任一已登记目标仓库、调整波次并保存草案。保存只记录计划，不会启动
              Agent。
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-dashed border-neutral-200 bg-[#FAFAFA]/60 px-6 py-14 text-center">
        <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200/80 bg-white text-neutral-500">
          <CheckCircleIcon size={20} />
        </span>
        <p className="text-[14px] font-medium text-neutral-900">
          当前没有待处理的拆分草案
        </p>
        <p className="mx-auto mt-1.5 max-w-lg text-[13px] text-neutral-500">
          先连接代码平台并登记 Issue 仓库，再从任务编排导入需求。Agent
          派发、CI、PR/MR 审查和合并卡口属于后续阶段。
        </p>
      </section>
    </PageContainer>
  )
}
