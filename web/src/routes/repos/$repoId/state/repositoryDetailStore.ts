import { create } from 'zustand'
import type { SourceDetailData } from '../../../../components/SourceDetailDrawer'
import type {
  Repository,
  RepositoryIssueCandidate,
  RepositoryPullRequest,
} from '../../types'

type StoreUpdate<T> = T | ((current: T) => T)
type DetailTab = 'issues' | 'pulls'

function resolveUpdate<T>(current: T, update: StoreUpdate<T>): T {
  return typeof update === 'function'
    ? (update as (current: T) => T)(current)
    : update
}

interface RepositoryDetailState {
  repository: Repository | null
  issues: RepositoryIssueCandidate[]
  pullRequests: RepositoryPullRequest[]
  tab: DetailTab
  issuePage: number
  pullPage: number
  hasMoreIssues: boolean
  hasMorePulls: boolean
  loadedRepoId: string | null
  loadingMore: boolean
  error: string
  drawerOpen: boolean
  drawerKind: 'issue' | 'pull'
  drawerLoading: boolean
  drawerError: string
  drawerDetail: SourceDetailData | null
  importingIssue: boolean
  setRepository: (repository: Repository | null) => void
  setIssues: (issues: StoreUpdate<RepositoryIssueCandidate[]>) => void
  setPullRequests: (pullRequests: StoreUpdate<RepositoryPullRequest[]>) => void
  setTab: (tab: DetailTab) => void
  setIssuePage: (page: number) => void
  setPullPage: (page: number) => void
  setHasMoreIssues: (hasMore: boolean) => void
  setHasMorePulls: (hasMore: boolean) => void
  setLoadedRepoId: (repoId: string) => void
  setLoadingMore: (loadingMore: boolean) => void
  setError: (error: string) => void
  setDrawerOpen: (open: boolean) => void
  setDrawerKind: (kind: 'issue' | 'pull') => void
  setDrawerLoading: (loading: boolean) => void
  setDrawerError: (error: string) => void
  setDrawerDetail: (detail: StoreUpdate<SourceDetailData | null>) => void
  setImportingIssue: (importing: boolean) => void
  reset: () => void
}

const initialState = {
  repository: null as Repository | null,
  issues: [] as RepositoryIssueCandidate[],
  pullRequests: [] as RepositoryPullRequest[],
  tab: 'issues' as DetailTab,
  issuePage: 1,
  pullPage: 1,
  hasMoreIssues: false,
  hasMorePulls: false,
  loadedRepoId: null as string | null,
  loadingMore: false,
  error: '',
  drawerOpen: false,
  drawerKind: 'issue' as 'issue' | 'pull',
  drawerLoading: false,
  drawerError: '',
  drawerDetail: null as SourceDetailData | null,
  importingIssue: false,
}

export const useRepositoryDetailStore = create<RepositoryDetailState>(
  (set) => ({
    ...initialState,
    setRepository: (repository) => set({ repository }),
    setIssues: (issues) =>
      set((state) => ({ issues: resolveUpdate(state.issues, issues) })),
    setPullRequests: (pullRequests) =>
      set((state) => ({
        pullRequests: resolveUpdate(state.pullRequests, pullRequests),
      })),
    setTab: (tab) => set({ tab }),
    setIssuePage: (issuePage) => set({ issuePage }),
    setPullPage: (pullPage) => set({ pullPage }),
    setHasMoreIssues: (hasMoreIssues) => set({ hasMoreIssues }),
    setHasMorePulls: (hasMorePulls) => set({ hasMorePulls }),
    setLoadedRepoId: (loadedRepoId) => set({ loadedRepoId }),
    setLoadingMore: (loadingMore) => set({ loadingMore }),
    setError: (error) => set({ error }),
    setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
    setDrawerKind: (drawerKind) => set({ drawerKind }),
    setDrawerLoading: (drawerLoading) => set({ drawerLoading }),
    setDrawerError: (drawerError) => set({ drawerError }),
    setDrawerDetail: (drawerDetail) =>
      set((state) => ({
        drawerDetail: resolveUpdate(state.drawerDetail, drawerDetail),
      })),
    setImportingIssue: (importingIssue) => set({ importingIssue }),
    reset: () => set({ ...initialState }),
  }),
)
