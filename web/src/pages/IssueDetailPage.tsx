import { Link, useParams } from '@tanstack/react-router'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowLeftIcon,
  CheckIcon,
  DotsSixVerticalIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { PageContainer } from '../components/layout/PageContainer'
import {
  moveTask,
  reindex,
  sortTasks,
  type WorkflowTask,
} from './workflowLayout'

type Subtask = WorkflowTask

interface IssuePlan {
  id: string
  provider: string
  project_path: string
  issue_iid: number
  title: string
  description: string
  web_url: string
  status: string
  workflow_revision: number
  updated_at: string
  subtasks: Subtask[]
}

interface Repository {
  id: string
  provider: string
  name: string
  project_path: string
  kind: string
  purposes?: string[]
}

interface APIEnvelope<T> {
  code: number
  message: string
  data: T
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const envelope = (await response.json()) as APIEnvelope<T>
  if (!response.ok || envelope.code !== 0) {
    throw new Error(envelope.message || '请求失败，请稍后重试')
  }
  return envelope.data
}

function SortableTask({
  task,
  repositories,
  editable,
  onChange,
  onRemove,
}: {
  task: Subtask
  repositories: Repository[]
  editable: boolean
  onChange: (task: Subtask) => void
  onRemove: () => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: !editable })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
  }

  return (
    <article
      ref={setNodeRef}
      style={style}
      className="min-w-0 overflow-hidden rounded-xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
    >
      <div className="mb-3 flex min-w-0 items-start gap-2">
        <button
          ref={setActivatorNodeRef}
          type="button"
          aria-label={`拖动${task.title || '未命名任务'}`}
          className="mt-1 shrink-0 cursor-grab rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 disabled:cursor-not-allowed"
          disabled={!editable}
          {...attributes}
          {...listeners}
        >
          <DotsSixVerticalIcon size={17} />
        </button>
        <div className="min-w-0 flex-1 space-y-2.5">
          <label className="block">
            <span className="sr-only">任务标题</span>
            <input
              aria-label="任务标题"
              value={task.title}
              disabled={!editable}
              onChange={(event) =>
                onChange({ ...task, title: event.target.value })
              }
              placeholder="子任务标题"
              className="w-full rounded-md border border-neutral-200 px-2.5 py-2 text-[13px] font-medium text-neutral-900 outline-none transition focus:border-neutral-400 disabled:bg-neutral-50"
            />
          </label>
          <label className="block">
            <span className="sr-only">目标仓库</span>
            <select
              aria-label="目标仓库"
              value={task.repository_id}
              disabled={!editable}
              onChange={(event) =>
                onChange({ ...task, repository_id: event.target.value })
              }
              className="w-full min-w-0 max-w-full truncate rounded-md border border-neutral-200 bg-white px-2.5 py-2 text-[12px] text-neutral-700 outline-none focus:border-neutral-400 disabled:bg-neutral-50"
            >
              <option value="">选择目标仓库</option>
              {repositories.map((repository) => (
                <option key={repository.id} value={repository.id}>
                  {repository.provider.toUpperCase()} · {repository.name} ·{' '}
                  {repository.project_path}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="sr-only">执行 Prompt</span>
            <textarea
              aria-label="执行 Prompt"
              value={task.prompt}
              disabled={!editable}
              onChange={(event) =>
                onChange({ ...task, prompt: event.target.value })
              }
              placeholder="执行指令 Prompt"
              rows={3}
              className="w-full resize-y rounded-md border border-neutral-200 px-2.5 py-2 text-[12px] leading-relaxed text-neutral-700 outline-none focus:border-neutral-400 disabled:bg-neutral-50"
            />
          </label>
        </div>
        {editable ? (
          <button
            type="button"
            aria-label={`删除${task.title || '未命名任务'}`}
            onClick={onRemove}
            className="shrink-0 rounded-md p-1.5 text-neutral-400 transition hover:bg-red-50 hover:text-red-600"
          >
            <TrashIcon size={15} />
          </button>
        ) : null}
      </div>
    </article>
  )
}

function WaveColumn({
  wave,
  tasks,
  repositories,
  editable,
  onChange,
  onRemove,
  onAdd,
  onRemoveWave,
}: {
  wave: number
  tasks: Subtask[]
  repositories: Repository[]
  editable: boolean
  onChange: (task: Subtask) => void
  onRemove: (taskId: string) => void
  onAdd: () => void
  onRemoveWave: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `wave-${wave}` })
  return (
    <section
      ref={setNodeRef}
      aria-label={`波次 ${wave}`}
      className={`min-h-56 min-w-0 overflow-hidden rounded-2xl border p-4 transition-colors ${isOver ? 'border-neutral-500 bg-neutral-100/80' : 'border-neutral-200/80 bg-[#FAFAFA]/70'}`}
    >
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-[13px] font-semibold text-neutral-900">
            波次 {wave}
          </h3>
          <p className="mt-0.5 text-[11px] text-neutral-500">
            {tasks.length} 个子任务
          </p>
        </div>
        {editable && tasks.length === 0 ? (
          <button
            type="button"
            aria-label={`删除波次 ${wave}`}
            onClick={onRemoveWave}
            className="rounded-md p-1.5 text-neutral-400 hover:bg-white hover:text-red-600"
          >
            <XIcon size={15} />
          </button>
        ) : null}
      </header>
      <SortableContext
        items={tasks.map((task) => task.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-3">
          {tasks.map((task) => (
            <SortableTask
              key={task.id}
              task={task}
              repositories={repositories}
              editable={editable}
              onChange={onChange}
              onRemove={() => onRemove(task.id)}
            />
          ))}
        </div>
      </SortableContext>
      {editable ? (
        <button
          type="button"
          onClick={onAdd}
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 bg-white/70 px-3 py-2 text-[12px] font-medium text-neutral-600 transition hover:border-neutral-400 hover:text-neutral-900"
        >
          <PlusIcon size={14} />
          添加子任务
        </button>
      ) : null}
    </section>
  )
}

export function IssueDetailPage() {
  const { issueId } = useParams({ from: '/_app/issues/$issueId' })
  const [plan, setPlan] = useState<IssuePlan | null>(null)
  const [tasks, setTasks] = useState<Subtask[]>([])
  const [repositories, setRepositories] = useState<Repository[]>([])
  const [loadedIssueId, setLoadedIssueId] = useState<string | null>(null)
  const loading = loadedIssueId !== issueId
  const [saving, setSaving] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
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
    Promise.all([
      request<IssuePlan>(`/issues/${encodeURIComponent(issueId)}`),
      request<{ items: Repository[] }>('/repos'),
    ])
      .then(([issuePlan, repositoryResponse]) => {
        if (cancelled) return
        setPlan(issuePlan)
        setTasks(reindex(issuePlan.subtasks ?? []))
        setHasChanges(false)
        setRepositories(
          repositoryResponse.items.filter(
            (repo) =>
              repo.purposes?.includes('business') ?? repo.kind === 'business',
          ),
        )
        setLoadedIssueId(issueId)
        setError('')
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
  }, [issueId])

  function updateTask(updated: Subtask) {
    setTasks((current) =>
      current.map((task) => (task.id === updated.id ? updated : task)),
    )
    setHasChanges(true)
  }

  function addTask(wave: number) {
    const id = `new-${crypto.randomUUID()}`
    setTasks((current) =>
      reindex([
        ...current,
        {
          id,
          title: '',
          prompt: '',
          repository_id: '',
          repository_name: '',
          execution_wave: wave,
          sort_order: current.filter((task) => task.execution_wave === wave)
            .length,
          status: 'QUEUED',
        },
      ]),
    )
    setHasChanges(true)
    setNotice('')
  }

  function removeTask(taskId: string) {
    setTasks((current) => reindex(current.filter((task) => task.id !== taskId)))
    setHasChanges(true)
    setNotice('')
  }

  function removeWave(wave: number) {
    setTasks((current) =>
      reindex(
        current.map((task) =>
          task.execution_wave > wave
            ? { ...task, execution_wave: task.execution_wave - 1 }
            : task,
        ),
      ),
    )
    setHasChanges(true)
    setNotice('')
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over) return
    setTasks((current) => moveTask(current, String(active.id), String(over.id)))
    setHasChanges(true)
    setNotice('')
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
      const saved = await request<IssuePlan>(
        `/issues/${encodeURIComponent(plan.id)}/plan`,
        {
          method: 'PUT',
          body: JSON.stringify({
            expected_revision: plan.workflow_revision,
            subtasks: tasks.map(
              ({
                id,
                title,
                prompt,
                repository_id,
                execution_wave,
                sort_order,
              }) => ({
                ...(id.startsWith('new-') ? {} : { id }),
                title,
                prompt,
                repository_id,
                execution_wave,
                sort_order,
              }),
            ),
          }),
        },
      )
      setPlan(saved)
      setTasks(reindex(saved.subtasks ?? []))
      setHasChanges(false)
      setNotice('拆分计划已保存；当前操作不会派发任务。')
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : '保存拆分计划失败',
      )
    } finally {
      setSaving(false)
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
            <button
              type="button"
              onClick={() => void save()}
              disabled={loading || saving || !plan || !hasChanges}
              className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckIcon size={14} weight="bold" />
              {saving ? '保存中…' : '保存计划'}
            </button>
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
      {error ? (
        <div
          role="alert"
          className="break-words rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="break-words rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800"
        >
          {notice}
        </div>
      ) : null}
      {loading ? (
        <div className="rounded-2xl border border-neutral-200 bg-white px-6 py-12 text-center text-[13px] text-neutral-500">
          正在读取拆分计划…
        </div>
      ) : plan ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200/80 bg-white px-4 py-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-neutral-600">
              <span
                title={`${plan.provider.toUpperCase()} · ${plan.project_path} #${plan.issue_iid}`}
                className="min-w-0 max-w-full truncate"
              >
                来源：{plan.provider.toUpperCase()} · {plan.project_path} #
                {plan.issue_iid}
              </span>
              <span className="shrink-0 whitespace-nowrap">
                状态：{plan.status}
              </span>
              <span className="shrink-0 whitespace-nowrap">
                {!editable
                  ? '计划已锁定'
                  : hasChanges
                    ? '有未保存更改'
                    : '计划已保存'}
              </span>
            </div>
            {plan.web_url ? (
              <a
                href={plan.web_url}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 whitespace-nowrap text-[12px] font-medium text-neutral-700 underline decoration-neutral-300 underline-offset-2 hover:text-neutral-950"
              >
                查看来源 Issue
              </a>
            ) : null}
          </div>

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
                <WaveColumn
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
            <button
              type="button"
              onClick={() => addTask(waves.length + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[12px] font-medium text-neutral-700 transition hover:bg-neutral-50"
            >
              <PlusIcon size={14} />
              添加执行波次
            </button>
          ) : null}
          <p className="text-[12px] leading-relaxed text-neutral-500">
            波次仅保存为拆分计划信息；此 MVP
            不会自动派发任务，也不会据此启动调度。
          </p>
        </>
      ) : null}
    </PageContainer>
  )
}
