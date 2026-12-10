import { CpuIcon } from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

const METRICS = [
  { label: '运行中容器', value: '0' },
  { label: '排队等待中', value: '0' },
  { label: '并发上限', value: '未配置' },
]

export function RunsPage() {
  return (
    <PageContainer
      title="执行监控"
      badge="Agent Runner"
      description="实时查看全局 Docker 隔离容器的运行状态、并发槽位占用，支持快捷取消或重试失败子任务。"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {METRICS.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-neutral-200/80 bg-white p-5"
          >
            <div className="text-[12.5px] text-neutral-500">{item.label}</div>
            <div className="mt-2 font-mono text-[22px] font-medium tracking-tight text-neutral-950">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 bg-[#FAFAFA]/60 px-6 py-16 text-center">
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200/80 bg-white text-neutral-500">
          <CpuIcon size={20} weight="regular" />
        </span>
        <p className="text-[14px] font-medium text-neutral-900">
          暂无活跃的执行任务
        </p>
        <p className="mt-1.5 max-w-md text-[13px] text-neutral-500">
          派发子任务至中央 agent-runner 后，这里会实时同步 Pipeline
          与容器执行状态。
        </p>
      </section>
    </PageContainer>
  )
}
