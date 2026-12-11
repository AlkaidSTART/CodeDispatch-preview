import { CpuIcon } from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

export function RunsPage() {
  return (
    <PageContainer
      title="执行监控"
      badge="后续阶段"
      description="首个多平台 MVP 支持账号连接、Issue 导入、仓库自动扫描登记和拆分草案保存；任务派发与 Runner 监控尚未启用。"
    >
      <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 bg-[#FAFAFA]/60 px-6 py-16 text-center">
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200/80 bg-white text-neutral-500">
          <CpuIcon size={20} weight="regular" />
        </span>
        <p className="text-[14px] font-medium text-neutral-900">
          当前未开放任务执行
        </p>
        <p className="mt-1.5 max-w-md text-[13px] text-neutral-500">
          任务派发、CI/Webhook 同步和跨平台 PR/MR 会在后续 Provider
          执行闭环阶段实现。
        </p>
      </section>
    </PageContainer>
  )
}
