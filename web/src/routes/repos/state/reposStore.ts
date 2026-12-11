import { create } from 'zustand'
import type { CandidateRow, Provider, Repository } from '../types'

type StoreUpdate<T> = T | ((current: T) => T)

function resolveUpdate<T>(current: T, update: StoreUpdate<T>): T {
  return typeof update === 'function'
    ? (update as (current: T) => T)(current)
    : update
}

interface ReposState {
  providers: Provider[]
  repos: Repository[]
  scanOpen: boolean
  scanProvider: string
  candidates: CandidateRow[]
  scanning: boolean
  saving: boolean
  repositoryToDelete: Repository | null
  deleting: boolean
  deleteError: string
  error: string
  notice: string
  initialize: (scanProvider: string, notice: string) => void
  setProviders: (providers: Provider[]) => void
  setRepos: (repos: StoreUpdate<Repository[]>) => void
  setScanOpen: (open: boolean) => void
  setScanProvider: (provider: string) => void
  setCandidates: (candidates: StoreUpdate<CandidateRow[]>) => void
  setScanning: (scanning: boolean) => void
  setSaving: (saving: boolean) => void
  setRepositoryToDelete: (repository: Repository | null) => void
  setDeleting: (deleting: boolean) => void
  setDeleteError: (error: string) => void
  setError: (error: string) => void
  setNotice: (notice: string) => void
  reset: () => void
}

const initialState = {
  providers: [] as Provider[],
  repos: [] as Repository[],
  scanOpen: false,
  scanProvider: 'gitlab',
  candidates: [] as CandidateRow[],
  scanning: false,
  saving: false,
  repositoryToDelete: null as Repository | null,
  deleting: false,
  deleteError: '',
  error: '',
  notice: '',
}

export const useReposStore = create<ReposState>((set) => ({
  ...initialState,
  initialize: (scanProvider, notice) =>
    set({ ...initialState, scanProvider, notice }),
  setProviders: (providers) => set({ providers }),
  setRepos: (repos) =>
    set((state) => ({ repos: resolveUpdate(state.repos, repos) })),
  setScanOpen: (scanOpen) => set({ scanOpen }),
  setScanProvider: (scanProvider) => set({ scanProvider }),
  setCandidates: (candidates) =>
    set((state) => ({
      candidates: resolveUpdate(state.candidates, candidates),
    })),
  setScanning: (scanning) => set({ scanning }),
  setSaving: (saving) => set({ saving }),
  setRepositoryToDelete: (repositoryToDelete) => set({ repositoryToDelete }),
  setDeleting: (deleting) => set({ deleting }),
  setDeleteError: (deleteError) => set({ deleteError }),
  setError: (error) => set({ error }),
  setNotice: (notice) => set({ notice }),
  reset: () => set({ ...initialState }),
}))
