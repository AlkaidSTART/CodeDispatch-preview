import { create } from 'zustand'
import type {
  LLMGatewayClientKey,
  LLMGatewayClientKeyCreated,
  LLMGatewayConnection,
  LLMGatewayTestResult,
  LLMProtocol,
} from '../types'

type StoreUpdate<T> = T | ((current: T) => T)

function resolveUpdate<T>(current: T, update: StoreUpdate<T>): T {
  return typeof update === 'function'
    ? (update as (current: T) => T)(current)
    : update
}

interface ModelsState {
  loading: boolean
  connections: LLMGatewayConnection[]
  selectedConnectionId: string
  connectionName: string
  protocol: LLMProtocol
  baseUrl: string
  clearApiKey: boolean
  availableModels: string[]
  defaultModel: string
  codingModel: string
  splitModel: string
  reviewModel: string
  clientKeys: LLMGatewayClientKey[]
  newKeyName: string
  createdKey: LLMGatewayClientKeyCreated | null
  savingConnection: boolean
  testing: boolean
  deletingConnection: boolean
  savingRoutes: boolean
  savingKey: boolean
  revokingKeyId: string
  error: string
  notice: string
  testResult: LLMGatewayTestResult | null
  applyConnections: (connections: LLMGatewayConnection[]) => void
  applyClientKeys: (keys: LLMGatewayClientKey[]) => void
  selectConnection: (connection: LLMGatewayConnection | null) => void
  applyRouteConfig: (config: {
    default_model: string
    coding_model: string
    split_model: string
    review_model: string
  }) => void
  setLoading: (loading: boolean) => void
  setConnectionName: (name: string) => void
  setProtocol: (protocol: LLMProtocol) => void
  setBaseUrl: (baseUrl: string) => void
  setClearApiKey: (clearApiKey: boolean) => void
  setAvailableModels: (models: StoreUpdate<string[]>) => void
  setDefaultModel: (model: string) => void
  setCodingModel: (model: string) => void
  setSplitModel: (model: string) => void
  setReviewModel: (model: string) => void
  setNewKeyName: (name: string) => void
  setCreatedKey: (key: LLMGatewayClientKeyCreated | null) => void
  setSavingConnection: (saving: boolean) => void
  setTesting: (testing: boolean) => void
  setDeletingConnection: (deleting: boolean) => void
  setSavingRoutes: (saving: boolean) => void
  setSavingKey: (saving: boolean) => void
  setRevokingKeyId: (keyId: string) => void
  setError: (error: string) => void
  setNotice: (notice: string) => void
  setTestResult: (result: LLMGatewayTestResult | null) => void
  reset: () => void
}

const emptyConnectionForm = {
  selectedConnectionId: '',
  connectionName: '',
  protocol: 'openai' as LLMProtocol,
  baseUrl: '',
  clearApiKey: false,
  availableModels: [] as string[],
}

const initialState = {
  loading: true,
  connections: [] as LLMGatewayConnection[],
  ...emptyConnectionForm,
  defaultModel: '',
  codingModel: '',
  splitModel: '',
  reviewModel: '',
  clientKeys: [] as LLMGatewayClientKey[],
  newKeyName: '',
  createdKey: null as LLMGatewayClientKeyCreated | null,
  savingConnection: false,
  testing: false,
  deletingConnection: false,
  savingRoutes: false,
  savingKey: false,
  revokingKeyId: '',
  error: '',
  notice: '',
  testResult: null as LLMGatewayTestResult | null,
}

export const useModelsStore = create<ModelsState>((set) => ({
  ...initialState,
  applyConnections: (connections) =>
    set((state) => {
      if (connections.length === 0) {
        return { connections, ...emptyConnectionForm }
      }
      const selected =
        connections.find((item) => item.id === state.selectedConnectionId) ??
        connections[0]
      return {
        connections,
        selectedConnectionId: selected.id,
        connectionName: selected.name,
        protocol: selected.protocol,
        baseUrl: selected.base_url,
        clearApiKey: false,
        availableModels: selected.available_models ?? [],
      }
    }),
  applyClientKeys: (clientKeys) => set({ clientKeys }),
  selectConnection: (connection) =>
    set(
      connection
        ? {
            selectedConnectionId: connection.id,
            connectionName: connection.name,
            protocol: connection.protocol,
            baseUrl: connection.base_url,
            clearApiKey: false,
            availableModels: connection.available_models ?? [],
            testResult: null,
            error: '',
            notice: '',
          }
        : {
            ...emptyConnectionForm,
            testResult: null,
            error: '',
            notice: '',
          },
    ),
  applyRouteConfig: (config) =>
    set({
      defaultModel: config.default_model ?? '',
      codingModel: config.coding_model ?? '',
      splitModel: config.split_model ?? '',
      reviewModel: config.review_model ?? '',
    }),
  setLoading: (loading) => set({ loading }),
  setConnectionName: (connectionName) => set({ connectionName }),
  setProtocol: (protocol) => set({ protocol }),
  setBaseUrl: (baseUrl) => set({ baseUrl }),
  setClearApiKey: (clearApiKey) => set({ clearApiKey }),
  setAvailableModels: (availableModels) =>
    set((state) => ({
      availableModels: resolveUpdate(state.availableModels, availableModels),
    })),
  setDefaultModel: (defaultModel) => set({ defaultModel }),
  setCodingModel: (codingModel) => set({ codingModel }),
  setSplitModel: (splitModel) => set({ splitModel }),
  setReviewModel: (reviewModel) => set({ reviewModel }),
  setNewKeyName: (newKeyName) => set({ newKeyName }),
  setCreatedKey: (createdKey) => set({ createdKey }),
  setSavingConnection: (savingConnection) => set({ savingConnection }),
  setTesting: (testing) => set({ testing }),
  setDeletingConnection: (deletingConnection) => set({ deletingConnection }),
  setSavingRoutes: (savingRoutes) => set({ savingRoutes }),
  setSavingKey: (savingKey) => set({ savingKey }),
  setRevokingKeyId: (revokingKeyId) => set({ revokingKeyId }),
  setError: (error) => set({ error }),
  setNotice: (notice) => set({ notice }),
  setTestResult: (testResult) => set({ testResult }),
  reset: () => set({ ...initialState }),
}))
