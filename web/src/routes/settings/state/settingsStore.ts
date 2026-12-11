import { create } from 'zustand'
import type { Settings } from '../types'

type StoreUpdate<T> = T | ((current: T) => T)

function resolveUpdate<T>(current: T, update: StoreUpdate<T>): T {
  return typeof update === 'function'
    ? (update as (current: T) => T)(current)
    : update
}

interface SettingsState {
  settings: Settings | null
  username: string
  error: string
  notice: string
  connecting: string
  signingOut: boolean
  initialize: (error: string, notice: string) => void
  setSettings: (settings: StoreUpdate<Settings | null>) => void
  setUsername: (username: string) => void
  setError: (error: string) => void
  setNotice: (notice: string) => void
  setConnecting: (provider: string) => void
  setSigningOut: (signingOut: boolean) => void
  reset: () => void
}

const initialState = {
  settings: null as Settings | null,
  username: '',
  error: '',
  notice: '',
  connecting: '',
  signingOut: false,
}

export const useSettingsStore = create<SettingsState>((set) => ({
  ...initialState,
  initialize: (error, notice) => set({ ...initialState, error, notice }),
  setSettings: (settings) =>
    set((state) => ({ settings: resolveUpdate(state.settings, settings) })),
  setUsername: (username) => set({ username }),
  setError: (error) => set({ error }),
  setNotice: (notice) => set({ notice }),
  setConnecting: (connecting) => set({ connecting }),
  setSigningOut: (signingOut) => set({ signingOut }),
  reset: () => set({ ...initialState }),
}))
