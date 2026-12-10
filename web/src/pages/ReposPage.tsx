import { GitBranchIcon, PlusIcon } from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

export function ReposPage() {
  return (
    <PageContainer
      title="业务仓库"
      badge="GitLab CE"
      description="登记作为需求来源的 Issue 仓库与纳管的前端业务仓库，维护仓库说明、技术栈标签与默认 Agent 镜像。"
      actions={
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 py-2 text-[13px] font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors hover:bg-neutral-800"
        >
          <PlusIcon size={14} weight="bold" />
          <span>登记仓库</span>
        </button>
      }
    >
      <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 bg-[#FAFAFA]/60 px-6 py-16 text-center">
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200/80 bg-white text-neutral-500">
          <GitBranchIcon size={20} weight="regular" />
        </span>
        <p className="text-[14px] font-medium text-neutral-900">
          尚未登记业务仓库
        </p>
        <p className="mt-1.5 max-w-md text-[13px] text-neutral-500">
          清晰的仓库简介与目录结构说明会直接注入拆分 LLM
          上下文，提升跨仓库拆解准确度。
        </p>
      </section>
    </PageContainer>
  )
}
