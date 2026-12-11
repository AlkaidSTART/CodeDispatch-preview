import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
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
            <WorkflowTaskCard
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
