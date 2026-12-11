const PLAN_STATUS_NAMES: Record<string, string> = {
  DRAFT: '待拆分',
  PENDING_APPROVAL: '待确认',
  RUNNING: '执行中',
  PARTIAL_MERGED: '部分合并',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}

export function planStatusLabel(status: string) {
  return PLAN_STATUS_NAMES[status] ?? status
}
