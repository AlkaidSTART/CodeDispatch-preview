import { Link } from '@tanstack/react-router'
import {
  ArrowRightIcon,
  CheckCircleIcon,
  GitMergeIcon,
  ListChecksIcon,
} from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

const GATE_CARDS = [
  {
    id: 'gate-plan',
    title: '人工卡口① · 待确认拆分',
    description:
      'LLM 已生成跨仓库拆分草案，等待研发工程师核对目标仓库、执行颗粒度与 Prompt 后派发。',
    count: 0,
    icon: ListChecksIcon,
  },
  {
    id: 'gate-merge',
    title: '人工卡口② · 待审查合并',
    description:
      '业务仓库 CI 已通过且预览/变更就绪，等待人工审查确认合并或附带意见打回重做。',
    count: 0,
    icon: GitMergeIcon,
  },
]

export function InboxPage() {
  return (
    <PageContainer
      title="待办中心"
      badge="双卡口聚合"
      description="集中处理需要人工决策的关键节点：确认 AI 拆分计划与放行就绪的跨仓库 MR。"
      actions={
        <Link
          to="/issues"
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-[13px] font-medium text-neutral-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:bg-neutral-50 hover:text-neutral-950"
        >
          <span>查看全部任务</span>
          <ArrowRightIcon size={14} weight="regular" />
        </Link>
      }
    >
      <div className="grid gap-5 md:grid-cols-2">
        {GATE_CARDS.map((card) => {
          const IconComponent = card.icon
          return (
            <section
              key={card.id}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200/80 bg-[#FAFAFA] text-neutral-700">
                    <IconComponent size={18} weight="regular" />
                  </span>
                  <span className="font-mono text-[22px] font-medium tracking-tight text-neutral-900">
                    {card.count}
                  </span>
                </div>
                <h2 className="text-[15px] font-medium text-neutral-950">
                  {card.title}
                </h2>
                <p className="text-[13px] leading-relaxed text-neutral-500">
                  {card.description}
                </p>
              </div>
            </section>
          )
        })}
      </div>

      <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 bg-[#FAFAFA]/60 px-6 py-16 text-center">
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200/80 bg-white text-neutral-500">
          <CheckCircleIcon size={20} weight="regular" />
        </span>
        <p className="text-[14px] font-medium text-neutral-900">
          当前没有待处理的人工卡口
        </p>
        <p className="mt-1.5 max-w-md text-[13px] text-neutral-500">
          当新的母 Issue 生成拆分草案，或子任务通过业务仓库 CI
          准备合并时，会自动出现在这里。
        </p>
      </section>
    </PageContainer>
  )
}
