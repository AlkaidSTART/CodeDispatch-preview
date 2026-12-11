import { create } from 'zustand'
import type {
  ApprovalPolicyId,
  WorkbenchAttachment,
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
  attachments: WorkbenchAttachment[]
  messages: WorkbenchMessage[]
  setRemoteData: (data: WorkbenchRemoteData) => void
  setSelectedModel: (model: string) => void
  setMode: (mode: WorkbenchModeId) => void
  setApprovalPolicy: (policy: ApprovalPolicyId) => void
  selectRepository: (item: WorkbenchContextItem | null) => void
  toggleIssue: (item: WorkbenchContextItem) => void
  removeContext: (id: string) => void
  addAttachments: (items: WorkbenchAttachment[]) => void
  removeAttachment: (id: string) => void
  clearAttachments: () => void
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
  attachments: [] as WorkbenchAttachment[],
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
  selectRepository: (item) =>
    set((state) => {
      const contexts = state.attachedContexts.filter(
        (entry) => entry.kind !== 'repo',
      )
      return {
        attachedContexts: item ? [item, ...contexts] : contexts,
      }
    }),
  toggleIssue: (item) =>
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
  addAttachments: (items) =>
    set((state) => {
      const seen = new Set(state.attachments.map((item) => item.id))
      const next = [...state.attachments]
      for (const item of items) {
        if (seen.has(item.id)) continue
        seen.add(item.id)
        next.push(item)
      }
      return { attachments: next }
    }),
  removeAttachment: (id) =>
    set((state) => ({
      attachments: state.attachments.filter((item) => item.id !== id),
    })),
  clearAttachments: () => set({ attachments: [] }),
  appendMessages: (messages) =>
    set((state) => ({ messages: [...state.messages, ...messages] })),
  resetConversation: () =>
    set({ messages: [], attachedContexts: [], attachments: [] }),
  reset: () => set({ ...initialState }),
}))
