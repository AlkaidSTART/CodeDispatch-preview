import { Link, useParams } from '@tanstack/react-router'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { ArrowLeftIcon, CheckIcon, PlusIcon } from '@phosphor-icons/react'
import { useEffect, useMemo } from 'react'
import { useResetStoreOnUnmount } from '../../../lib/useResetStoreOnUnmount'
import { PageContainer } from '../../../components/layout/PageContainer'
import { SourceDetailDrawer } from '../../../components/SourceDetailDrawer'
import { Button, Notice } from '../../../components/ui'
import { stateLabel } from '../../repos/model'
import {
  fetchIssuePlan,
  fetchIssueLabels,
  fetchIssueSourceDetail,
  fetchWorkflowRepositories,
  refreshIssueState,
  saveIssuePlan,
  updateIssueLabels,
} from '../api'
import { IssueLabelDialog } from '../components/IssueLabelDialog'
import { WorkflowWaveColumn } from '../components/WorkflowWaveColumn'
import { planStatusLabel } from '../model'
import {
  getIssueStateTone,
  getLabelTone,
  getPlanStatusTone,
  getProviderTone,
  getSaveStateTone,
} from '../theme'
import { useIssueDetailStore } from './state/issueDetailStore'
import { sortTasks } from '../workflowLayout'

export function IssueDetailPage() {
  const { issueId } = useParams({ from: '/_app/issues/$issueId' })
  const {
    plan,
    tasks,
    repositories,
    loadedIssueId,
    saving,
    hasChanges,
    error,
    notice,
    sourceDrawerOpen,
    sourceLoading,
    sourceError,
    sourceDetail,
    labelDialogOpen,
    labelLoading,
    labelCatalog,
    applyLoadedData,
    setPlan,
    setLoadedIssueId,
    setSaving,
    setError,
    setNotice,
    updateTask,
    addTask,
    removeTask,
    removeWave,
    moveTask,
    markSaved,
    openSourceDrawer,
    setSourceDetail,
    setSourceError,
    finishSourceLoading,
    closeSourceDrawer,
    setLabelLoading,
    setLabelDialogOpen,
    setLabelCatalog,
    reset,
  } = useIssueDetailStore()
  const activeRef = useResetStoreOnUnmount(reset)
  const loading = loadedIssueId !== issueId
  const editable =
    plan?.status === 'DRAFT' || plan?.status === 'PENDING_APPROVAL'
  const waves = useMemo(() => {
    const maxWave = Math.max(1, ...tasks.map((task) => task.execution_wave))
    return Array.from({ length: maxWave }, (_, index) => index + 1)
  }, [tasks])
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchIssuePlan(issueId), fetchWorkflowRepositories()])
      .then(([issuePlan, routeRepositories]) => {
        if (cancelled) return
        applyLoadedData(issuePlan, routeRepositories, issueId)
        void refreshIssueState(issueId)
          .then((refreshed) => {
            if (cancelled) return
            setPlan(refreshed)
            setNotice('来源 Issue 状态已同步')
          })
          .catch(() => {
            if (!cancelled) setNotice('来源 Issue 状态暂时无法刷新')
          })
      })
      .catch((requestError: unknown) => {
        if (!cancelled) {
          setLoadedIssueId(issueId)
          setError(
            requestError instanceof Error
              ? requestError.message
              : '读取编排计划失败',
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [applyLoadedData, issueId, setError, setLoadedIssueId, setNotice, setPlan])

  async function openSourceIssueDrawer() {
    if (!plan) return
    openSourceDrawer({
      number: plan.issue_iid,
      title: plan.title,
      body: plan.description,
      state: plan.state || 'open',
      author: '',
      labels: plan.labels ?? [],
      web_url: plan.web_url,
      created_at: '',
      updated_at: plan.updated_at,
      imported: true,
      issue_plan_id: plan.id,
      comments: [],
    })
    try {
      const detail = await fetchIssueSourceDetail(plan.id)
      if (!activeRef.current) return
      setSourceDetail(detail)
    } catch (reason) {
      if (activeRef.current) {
        setSourceError(
          reason instanceof Error ? reason.message : '读取来源 Issue 详情失败',
        )
      }
    } finally {
      if (activeRef.current) finishSourceLoading()
    }
  }

  async function openLabelDialog() {
    if (!plan) return
    setLabelLoading(true)
    setError('')
    try {
      const catalog = await fetchIssueLabels(plan.id)
      if (!activeRef.current) return
      setLabelCatalog(catalog)
      setLabelDialogOpen(true)
    } catch (requestError) {
      if (activeRef.current) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : '读取 Issue Labels 失败',
        )
      }
    } finally {
      if (activeRef.current) setLabelLoading(false)
    }
  }

  async function saveLabels(labels: string[]) {
    if (!plan) return
    const updated = await updateIssueLabels(plan.id, labels)
    if (!activeRef.current) return
    setPlan(updated)
    setLabelDialogOpen(false)
    setNotice('Issue Labels 已更新')
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over) return
    moveTask(String(active.id), String(over.id))
  }

  async function save() {
    if (!plan || !editable || saving) return
    const missingTitle = tasks.some((task) => !task.title.trim())
    if (missingTitle) {
      setError('请为每个子任务填写标题后再保存')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await saveIssuePlan(plan.id, plan.workflow_revision, tasks)
      if (!activeRef.current) return
      markSaved(saved)
      setNotice('拆分计划已保存；当前操作不会派发任务。')
    } catch (requestError) {
      if (activeRef.current) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : '保存拆分计划失败',
        )
      }
    } finally {
      if (activeRef.current) setSaving(false)
    }
  }

  return (
    <PageContainer
      title={plan ? `#${plan.issue_iid} ${plan.title}` : `Issue #${issueId}`}
      badge="拆分计划编辑"
      description={`${plan?.description ? `${plan.description} · ` : ''}编辑并保存跨平台拆分草案；保存不会派发 Agent。`}
      actions={
        <>
          {editable ? (
            <Button
              size="lg"
              leadingIcon={<CheckIcon size={14} weight="bold" />}
              onClick={() => void save()}
              disabled={loading || saving || !plan || !hasChanges}
              className="disabled:opacity-50"
            >
              {saving ? '保存中…' : '保存计划'}
            </Button>
          ) : null}
          <Link
            to="/issues"
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-[13px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-950"
          >
            <ArrowLeftIcon size={14} weight="regular" />
            <span>返回任务编排</span>
          </Link>
        </>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {loading ? (
        <div className="rounded-2xl border border-neutral-200 bg-white px-6 py-12 text-center text-[13px] text-neutral-500">
          正在读取拆分计划…
        </div>
      ) : plan ? (
        <>
          {(() => {
            const providerTone = getProviderTone(plan.provider)
            const issueStateTone = getIssueStateTone(plan.state)
            const planStatusTone = getPlanStatusTone(plan.status)
            const saveStateTone = getSaveStateTone(
              Boolean(editable),
              hasChanges,
            )

            return (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200/80 bg-white px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12px] text-neutral-600">
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium ${providerTone.badge}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${providerTone.dot}`}
                    />
                    {plan.provider.toUpperCase()}
                  </span>
                  <span
                    title={`${plan.provider.toUpperCase()} · ${plan.project_path} #${plan.issue_iid}`}
                    className="min-w-0 max-w-full truncate font-mono text-[11.5px] text-neutral-500"
                  >
                    {plan.project_path} #{plan.issue_iid}
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${issueStateTone.badge}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${issueStateTone.dot}`}
                    />
                    Issue：{stateLabel(plan.state)}
                    {plan.state_reason ? ` (${plan.state_reason})` : ''}
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${planStatusTone.badge}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${planStatusTone.dot}`}
                    />
                    编排：{planStatusLabel(plan.status)}
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${saveStateTone.badge}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${saveStateTone.dot}`}
                    />
                    {!editable
                      ? '计划已锁定'
                      : hasChanges
                        ? '有未保存更改'
                        : '计划已保存'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void openSourceIssueDrawer()}
                  className="shrink-0 whitespace-nowrap text-[12px] font-medium text-neutral-700 underline decoration-neutral-300 underline-offset-2 hover:text-neutral-950"
                >
                  查看来源 Issue
                </button>
              </div>
            )
          })()}

          <section className="rounded-xl border border-neutral-200/80 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span className="text-[12px] font-medium text-neutral-600">
                  Labels
                </span>
                {(plan.labels ?? []).length ? (
                  (plan.labels ?? []).map((label) => (
                    <span
                      key={label}
                      className={`rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium ${getLabelTone(label)}`}
                    >
                      {label}
                    </span>
                  ))
                ) : (
                  <span className="text-[12px] text-neutral-400">
                    暂无 Labels
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void openLabelDialog()}
                disabled={labelLoading}
                className="shrink-0 text-[12px] font-medium text-neutral-700 underline decoration-neutral-300 underline-offset-2 hover:text-neutral-950 disabled:cursor-not-allowed disabled:text-neutral-400"
              >
                {labelLoading ? '读取中…' : '编辑 Labels'}
              </button>
            </div>
          </section>

          {!editable ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
              当前计划状态不可编辑，任务布局已锁定。
            </div>
          ) : null}

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <div className="grid items-start gap-4 xl:grid-cols-2">
              {waves.map((wave) => (
                <WorkflowWaveColumn
                  key={wave}
                  wave={wave}
                  tasks={sortTasks(
                    tasks.filter((task) => task.execution_wave === wave),
                  )}
                  repositories={repositories}
                  editable={Boolean(editable)}
                  onChange={updateTask}
                  onRemove={removeTask}
                  onAdd={() => addTask(wave)}
                  onRemoveWave={() => removeWave(wave)}
                />
              ))}
            </div>
          </DndContext>

          {editable ? (
            <Button
              variant="secondary"
              leadingIcon={<PlusIcon size={14} />}
              onClick={() => addTask(waves.length + 1)}
            >
              添加执行波次
            </Button>
          ) : null}
          <p className="text-[12px] leading-relaxed text-neutral-500">
            波次仅保存为拆分计划信息；此 MVP
            不会自动派发任务，也不会据此启动调度。
          </p>
        </>
      ) : null}
      {labelDialogOpen && labelCatalog ? (
        <IssueLabelDialog
          issueTitle={plan ? `#${plan.issue_iid} ${plan.title}` : '当前 Issue'}
          selected={labelCatalog.selected}
          available={labelCatalog.available}
          onClose={() => setLabelDialogOpen(false)}
          onSave={saveLabels}
        />
      ) : null}
      <SourceDetailDrawer
        open={sourceDrawerOpen}
        kind="issue"
        loading={sourceLoading}
        error={sourceError}
        detail={sourceDetail}
        showPlanAction={false}
        onClose={closeSourceDrawer}
      />
    </PageContainer>
  )
}
