import { PageContainer } from '../components/layout/PageContainer'

const SETTING_SECTIONS = [
  {
    id: 'gitlab',
    title: 'GitLab 实例接入',
    description:
      '配置自建 GitLab CE 地址、Webhook Secret、平台高权限合并 Token 与 Agent 低权限执行 Token。',
  },
  {
    id: 'llm',
    title: 'LLM 网关与模型分配',
    description:
      '对接 LiteLLM / new-api 统一网关，分别为「任务拆分」「Agent 编码」「AI Review」指定默认模型。',
  },
  {
    id: 'policy',
    title: '执行并发与安全策略',
    description:
      '配置全局容器并发上限、单子任务超时时间与默认前端自检重试轮次。',
  },
]

export function SettingsPage() {
  return (
    <PageContainer
      title="系统设置"
      badge="全员开放"
      description="管理平台级接入凭证、多模型网关路由以及全局执行调度策略。"
    >
      <div className="space-y-4">
        {SETTING_SECTIONS.map((section) => (
          <section
            key={section.id}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-neutral-200/80 bg-white p-6 sm:flex-row sm:items-center"
          >
            <div className="space-y-1.5">
              <h2 className="text-[15px] font-medium text-neutral-950">
                {section.title}
              </h2>
              <p className="max-w-2xl text-[13px] leading-relaxed text-neutral-500">
                {section.description}
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-lg border border-neutral-200/80 bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-medium text-neutral-500">
              待配置
            </span>
          </section>
        ))}
      </div>
    </PageContainer>
  )
}
