import { create } from 'zustand'
import type {
  ApprovalPolicyId,
  WorkbenchContextItem,
  WorkbenchMessage,
  WorkbenchModeId,
  WorkbenchRemoteData,
} from '../types'

const initialRemoteData: WorkbenchRemoteData = {
  models: [],
  defaultModel: '',
  llmConfigured: false,
  repos: [],
  issues: [],
}

interface WorkbenchState {
  remoteData: WorkbenchRemoteData
  selectedModel: string
  mode: WorkbenchModeId
  approvalPolicy: ApprovalPolicyId
  attachedContexts: WorkbenchContextItem[]
  messages: WorkbenchMessage[]
  setRemoteData: (data: WorkbenchRemoteData) => void
  setSelectedModel: (model: string) => void
  setMode: (mode: WorkbenchModeId) => void
  setApprovalPolicy: (policy: ApprovalPolicyId) => void
  toggleContext: (item: WorkbenchContextItem) => void
  removeContext: (id: string) => void
  appendMessages: (messages: WorkbenchMessage[]) => void
  resetConversation: () => void
  reset: () => void
}

const initialState = {
  remoteData: initialRemoteData,
  selectedModel: '',
  mode: 'default' as WorkbenchModeId,
  approvalPolicy: 'ask' as ApprovalPolicyId,
  attachedContexts: [] as WorkbenchContextItem[],
  messages: [] as WorkbenchMessage[],
}

export const useWorkbenchStore = create<WorkbenchState>((set) => ({
  ...initialState,
  setRemoteData: (remoteData) =>
    set((state) => ({
      remoteData,
      selectedModel: state.selectedModel || remoteData.defaultModel,
    })),
  setSelectedModel: (selectedModel) => set({ selectedModel }),
  setMode: (mode) => set({ mode }),
  setApprovalPolicy: (approvalPolicy) => set({ approvalPolicy }),
  toggleContext: (item) =>
    set((state) => {
      const exists = state.attachedContexts.some(
        (entry) => entry.id === item.id,
      )
      return {
        attachedContexts: exists
          ? state.attachedContexts.filter((entry) => entry.id !== item.id)
          : [...state.attachedContexts, item],
      }
    }),
  removeContext: (id) =>
    set((state) => ({
      attachedContexts: state.attachedContexts.filter(
        (entry) => entry.id !== id,
      ),
    })),
  appendMessages: (messages) =>
    set((state) => ({ messages: [...state.messages, ...messages] })),
  resetConversation: () => set({ messages: [] }),
  reset: () => set({ ...initialState }),
}))
