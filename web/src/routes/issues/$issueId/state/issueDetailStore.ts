import { create } from 'zustand'
import type { SourceDetailData } from '../../../../components/SourceDetailDrawer'
import type {
  IssueLabelCatalog,
  IssuePlan,
  Repository,
  WorkflowTask,
} from '../../types'
import { moveTask, reindex } from '../../workflowLayout'

interface IssueDetailState {
  plan: IssuePlan | null
  tasks: WorkflowTask[]
  repositories: Repository[]
  loadedIssueId: string | null
  saving: boolean
  hasChanges: boolean
  error: string
  notice: string
  sourceDrawerOpen: boolean
  sourceLoading: boolean
  sourceError: string
  sourceDetail: SourceDetailData | null
  labelDialogOpen: boolean
  labelLoading: boolean
  labelCatalog: IssueLabelCatalog | null
  applyLoadedData: (
    plan: IssuePlan,
    repositories: Repository[],
    issueId: string,
  ) => void
  setPlan: (plan: IssuePlan) => void
  setLoadedIssueId: (issueId: string) => void
  setSaving: (saving: boolean) => void
  setHasChanges: (hasChanges: boolean) => void
  setError: (error: string) => void
  setNotice: (notice: string) => void
  updateTask: (task: WorkflowTask) => void
  addTask: (wave: number) => void
  removeTask: (taskId: string) => void
  removeWave: (wave: number) => void
  moveTask: (activeId: string, overId: string) => void
  markSaved: (plan: IssuePlan) => void
  openSourceDrawer: (detail: SourceDetailData) => void
  setSourceDetail: (detail: SourceDetailData) => void
  setSourceError: (error: string) => void
  finishSourceLoading: () => void
  closeSourceDrawer: () => void
  setLabelLoading: (loading: boolean) => void
  setLabelDialogOpen: (open: boolean) => void
  setLabelCatalog: (catalog: IssueLabelCatalog) => void
  reset: () => void
}

const initialState = {
  plan: null as IssuePlan | null,
  tasks: [] as WorkflowTask[],
  repositories: [] as Repository[],
  loadedIssueId: null as string | null,
  saving: false,
  hasChanges: false,
  error: '',
  notice: '',
  sourceDrawerOpen: false,
  sourceLoading: false,
  sourceError: '',
  sourceDetail: null as SourceDetailData | null,
  labelDialogOpen: false,
  labelLoading: false,
  labelCatalog: null as IssueLabelCatalog | null,
}

export const useIssueDetailStore = create<IssueDetailState>((set) => ({
  ...initialState,
  applyLoadedData: (plan, repositories, loadedIssueId) =>
    set({
      plan,
      tasks: reindex(plan.subtasks ?? []),
      repositories,
      loadedIssueId,
      hasChanges: false,
      error: '',
    }),
  setPlan: (plan) => set({ plan }),
  setLoadedIssueId: (loadedIssueId) => set({ loadedIssueId }),
  setSaving: (saving) => set({ saving }),
  setHasChanges: (hasChanges) => set({ hasChanges }),
  setError: (error) => set({ error }),
  setNotice: (notice) => set({ notice }),
  updateTask: (updated) =>
    set((state) => ({
      tasks: state.tasks.map((task) =>
        task.id === updated.id ? updated : task,
      ),
      hasChanges: true,
    })),
  addTask: (wave) =>
    set((state) => ({
      tasks: reindex([
        ...state.tasks,
        {
          id: `new-${crypto.randomUUID()}`,
          title: '',
          prompt: '',
          repository_id: '',
          repository_name: '',
          execution_wave: wave,
          sort_order: state.tasks.filter(
            (task) => task.execution_wave === wave,
          ).length,
          status: 'QUEUED',
        },
      ]),
      hasChanges: true,
      notice: '',
    })),
  removeTask: (taskId) =>
    set((state) => ({
      tasks: reindex(state.tasks.filter((task) => task.id !== taskId)),
      hasChanges: true,
      notice: '',
    })),
  removeWave: (wave) =>
    set((state) => ({
      tasks: reindex(
        state.tasks.map((task) =>
          task.execution_wave > wave
            ? { ...task, execution_wave: task.execution_wave - 1 }
            : task,
        ),
      ),
      hasChanges: true,
      notice: '',
    })),
  moveTask: (activeId, overId) =>
    set((state) => ({
      tasks: moveTask(state.tasks, activeId, overId),
      hasChanges: true,
      notice: '',
    })),
  markSaved: (plan) =>
    set({
      plan,
      tasks: reindex(plan.subtasks ?? []),
      hasChanges: false,
    }),
  openSourceDrawer: (sourceDetail) =>
    set({
      sourceDrawerOpen: true,
      sourceLoading: true,
      sourceError: '',
      sourceDetail,
    }),
  setSourceDetail: (sourceDetail) => set({ sourceDetail }),
  setSourceError: (sourceError) => set({ sourceError }),
  finishSourceLoading: () => set({ sourceLoading: false }),
  closeSourceDrawer: () => set({ sourceDrawerOpen: false }),
  setLabelLoading: (labelLoading) => set({ labelLoading }),
  setLabelDialogOpen: (labelDialogOpen) => set({ labelDialogOpen }),
  setLabelCatalog: (labelCatalog) => set({ labelCatalog }),
  reset: () => set({ ...initialState }),
}))
