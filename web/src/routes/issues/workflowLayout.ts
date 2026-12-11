export interface WorkflowTask {
  id: string
  title: string
  prompt: string
  repository_id: string
  repository_name: string
  execution_wave: number
  sort_order: number
  status: string
}

export function sortTasks(tasks: WorkflowTask[]) {
  return [...tasks].sort(
    (a, b) =>
      a.execution_wave - b.execution_wave || a.sort_order - b.sort_order,
  )
}

export function reindex(tasks: WorkflowTask[]) {
  const waves = [...new Set(tasks.map((task) => task.execution_wave))].sort(
    (a, b) => a - b,
  )
  const nextOrder = new Map<number, number>()
  return [...tasks]
    .sort((a, b) => a.execution_wave - b.execution_wave)
    .map((task) => {
      const wave = waves.indexOf(task.execution_wave) + 1
      const sortOrder = nextOrder.get(wave) ?? 0
      nextOrder.set(wave, sortOrder + 1)
      return { ...task, execution_wave: wave, sort_order: sortOrder }
    })
}

export function moveTask(
  tasks: WorkflowTask[],
  activeId: string,
  overId: string,
) {
  const active = tasks.find((task) => task.id === activeId)
  if (!active || activeId === overId) return tasks
  const over = tasks.find((task) => task.id === overId)
  const targetWave = over
    ? over.execution_wave
    : Number(overId.replace('wave-', ''))
  if (!Number.isInteger(targetWave) || targetWave < 1) return tasks

  const target = sortTasks(
    tasks.filter(
      (task) => task.execution_wave === targetWave && task.id !== activeId,
    ),
  )
  const overIndex = over ? target.findIndex((task) => task.id === overId) : -1
  target.splice(overIndex < 0 ? target.length : overIndex, 0, {
    ...active,
    execution_wave: targetWave,
  })
  return reindex([
    ...tasks.filter(
      (task) => task.id !== activeId && task.execution_wave !== targetWave,
    ),
    ...target,
  ])
}
