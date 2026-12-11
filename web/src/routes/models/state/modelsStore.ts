import { create } from 'zustand'
import type { LLMGatewayConfig, LLMGatewayTestResult } from '../types'

type StoreUpdate<T> = T | ((current: T) => T)

function resolveUpdate<T>(current: T, update: StoreUpdate<T>): T {
  return typeof update === 'function'
    ? (update as (current: T) => T)(current)
    : update
}

interface ModelsState {
  loading: boolean
  config: LLMGatewayConfig | null
  baseUrl: string
  clearApiKey: boolean
  availableModels: string[]
  defaultModel: string
  codingModel: string
  splitModel: string
  reviewModel: string
  saving: boolean
  testing: boolean
  error: string
  notice: string
  testResult: LLMGatewayTestResult | null
  applyConfig: (config: LLMGatewayConfig) => void
  setLoading: (loading: boolean) => void
  setBaseUrl: (baseUrl: string) => void
  setClearApiKey: (clearApiKey: boolean) => void
  setAvailableModels: (models: StoreUpdate<string[]>) => void
  setDefaultModel: (model: string) => void
  setCodingModel: (model: string) => void
  setSplitModel: (model: string) => void
  setReviewModel: (model: string) => void
  setSaving: (saving: boolean) => void
  setTesting: (testing: boolean) => void
  setError: (error: string) => void
  setNotice: (notice: string) => void
  setTestResult: (result: LLMGatewayTestResult | null) => void
  reset: () => void
}

const initialState = {
  loading: true,
  config: null as LLMGatewayConfig | null,
  baseUrl: '',
  clearApiKey: false,
  availableModels: [] as string[],
  defaultModel: '',
  codingModel: '',
  splitModel: '',
  reviewModel: '',
  saving: false,
  testing: false,
  error: '',
  notice: '',
  testResult: null as LLMGatewayTestResult | null,
}

export const useModelsStore = create<ModelsState>((set) => ({
  ...initialState,
  applyConfig: (config) =>
    set({
      config,
      baseUrl: config.base_url ?? '',
      clearApiKey: false,
      availableModels: config.available_models ?? [],
      defaultModel: config.default_model ?? '',
      codingModel: config.coding_model ?? '',
      splitModel: config.split_model ?? '',
      reviewModel: config.review_model ?? '',
    }),
  setLoading: (loading) => set({ loading }),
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
  setSaving: (saving) => set({ saving }),
  setTesting: (testing) => set({ testing }),
  setError: (error) => set({ error }),
  setNotice: (notice) => set({ notice }),
  setTestResult: (testResult) => set({ testResult }),
  reset: () => set({ ...initialState }),
}))
