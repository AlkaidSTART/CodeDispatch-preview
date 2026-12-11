import { create } from 'zustand'
import type { AuthMode } from '../api'

interface LoginState {
  mode: AuthMode
  error: string
  submitting: boolean
  switchMode: (mode: AuthMode) => void
  setError: (error: string) => void
  setSubmitting: (submitting: boolean) => void
  reset: () => void
}

const initialState = {
  mode: 'login' as AuthMode,
  error: '',
  submitting: false,
}

export const useLoginStore = create<LoginState>((set) => ({
  ...initialState,
  switchMode: (mode) => set({ mode, error: '' }),
  setError: (error) => set({ error }),
  setSubmitting: (submitting) => set({ submitting }),
  reset: () => set({ ...initialState }),
}))
