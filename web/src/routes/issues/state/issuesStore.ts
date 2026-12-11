import { create } from 'zustand'
import type { Issue, PageData, Provider, Repository } from '../types'

interface IssuesState {
  issues: Issue[]
  repos: Repository[]
  providers: Provider[]
  importOpen: boolean
  error: string
  notice: string
  setPageData: (data: PageData) => void
  setImportOpen: (open: boolean) => void
  setError: (error: string) => void
  setNotice: (notice: string) => void
  reset: () => void
}

const initialState = {
  issues: [] as Issue[],
  repos: [] as Repository[],
  providers: [] as Provider[],
  importOpen: false,
  error: '',
  notice: '',
}

export const useIssuesStore = create<IssuesState>((set) => ({
  ...initialState,
  setPageData: ({ issues, repos, providers }) =>
    set({ issues, repos, providers }),
  setImportOpen: (importOpen) => set({ importOpen }),
  setError: (error) => set({ error }),
  setNotice: (notice) => set({ notice }),
  reset: () => set({ ...initialState }),
}))
