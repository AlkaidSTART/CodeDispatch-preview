import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { getWaveTheme } from '../theme'
import type { Repository, WorkflowTask } from '../types'
import { WorkflowTaskCard } from './WorkflowTaskCard'

interface WorkflowWaveColumnProps {
  wave: number
  tasks: WorkflowTask[]
  repositories: Repository[]
  editable: boolean
  onChange: (task: WorkflowTask) => void
  onRemove: (taskId: string) => void
  onAdd: () => void
  onRemoveWave: () => void
}

export function WorkflowWaveColumn({
  wave,
  tasks,
  repositories,
  editable,
  onChange,
  onRemove,
  onAdd,
  onRemoveWave,
}: WorkflowWaveColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: `wave-${wave}` })
  const waveTheme = getWaveTheme(wave)

  return (
    <section
      ref={setNodeRef}
      aria-label={`波次 ${wave}`}
      className={`min-h-56 min-w-0 overflow-hidden rounded-2xl border p-4 transition-colors ${isOver ? waveTheme.columnOver : waveTheme.column}`}
    >
      <header className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <h3
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold ${waveTheme.waveBadge}`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${waveTheme.dot}`}
            />
            波次 {wave}
          </h3>
          <p className={`text-[11.5px] font-medium ${waveTheme.countText}`}>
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
            <WorkflowTaskCard
              key={task.id}
              task={task}
              repositories={repositories}
              editable={editable}
              waveTheme={waveTheme}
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
          className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-[12px] font-medium transition ${waveTheme.addButton}`}
        >
          <PlusIcon size={14} />
          添加子任务
        </button>
      ) : null}
    </section>
  )
}
