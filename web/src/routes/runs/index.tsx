import { CpuIcon } from '@phosphor-icons/react'
import { PageContainer } from '../../components/layout/PageContainer'
import { EmptyState } from '../../components/ui'

export function RunsPage() {
  return (
    <PageContainer
      title="执行监控"
      badge="后续阶段"
      description="首个多平台 MVP 支持账号连接、Issue 导入、仓库自动扫描登记和拆分草案保存；任务派发与 Runner 监控尚未启用。"
    >
      <EmptyState
        icon={<CpuIcon size={20} weight="regular" />}
        title="当前未开放任务执行"
        description={
          <>
            任务派发、CI/Webhook 同步和跨平台 PR/MR 会在后续 Provider
            执行闭环阶段实现。
          </>
        }
      />
    </PageContainer>
  )
}
