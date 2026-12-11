import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { DotsSixVerticalIcon, TrashIcon } from '@phosphor-icons/react'
import { getWaveTheme, type WaveTheme } from '../theme'
import type { Repository, WorkflowTask } from '../types'

interface WorkflowTaskCardProps {
  task: WorkflowTask
  repositories: Repository[]
  editable: boolean
  waveTheme?: WaveTheme
  onChange: (task: WorkflowTask) => void
  onRemove: () => void
}

export function WorkflowTaskCard({
  task,
  repositories,
  editable,
  waveTheme,
  onChange,
  onRemove,
}: WorkflowTaskCardProps) {
  const theme = waveTheme ?? getWaveTheme(task.execution_wave)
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
      className={`min-w-0 overflow-hidden rounded-xl border bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors ${theme.cardAccent}`}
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
              className={`w-full rounded-md border border-neutral-200 px-2.5 py-2 text-[13px] font-medium text-neutral-900 outline-none transition disabled:bg-neutral-50 ${theme.inputFocus}`}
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
              className={`w-full min-w-0 max-w-full truncate rounded-md border border-neutral-200 bg-white px-2.5 py-2 text-[12px] text-neutral-700 outline-none transition disabled:bg-neutral-50 ${theme.inputFocus}`}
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
              className={`w-full resize-y rounded-md border border-neutral-200 px-2.5 py-2 text-[12px] leading-relaxed text-neutral-700 outline-none transition disabled:bg-neutral-50 ${theme.inputFocus}`}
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
