import { beforeEach, describe, expect, it } from 'vitest'
import { useIssueDetailStore } from '../routes/issues/$issueId/state/issueDetailStore'
import { useIssuesStore } from '../routes/issues/state/issuesStore'
import { useLoginStore } from '../routes/login/state/loginStore'
import { useModelsStore } from '../routes/models/state/modelsStore'
import { useRepositoryDetailStore } from '../routes/repos/$repoId/state/repositoryDetailStore'
import { useReposStore } from '../routes/repos/state/reposStore'
import { useSettingsStore } from '../routes/settings/state/settingsStore'
import { useWorkbenchStore } from '../routes/workbench/state/workbenchStore'
import type { IssuePlan } from '../routes/issues/types'

const issuePlan: IssuePlan = {
  id: 'plan-1',
  provider: 'github',
  project_path: 'team/app',
  issue_iid: 1,
  title: 'Route state',
  description: '',
  web_url: 'https://example.test/team/app/issues/1',
  state: 'open',
  labels: [],
  status: 'DRAFT',
  workflow_revision: 0,
  updated_at: '2026-12-11T08:00:00Z',
  subtasks: [],
}

beforeEach(() => {
  useIssuesStore.getState().reset()
  useIssueDetailStore.getState().reset()
  useReposStore.getState().reset()
  useRepositoryDetailStore.getState().reset()
  useModelsStore.getState().reset()
  useSettingsStore.getState().reset()
  useWorkbenchStore.getState().reset()
  useLoginStore.getState().reset()
})

describe('route-scoped stores', () => {
  it('issues stores own list and detail data independently', () => {
    useIssuesStore.getState().setPageData({
      issues: [
        {
          id: 'issue-1',
          provider: 'github',
          project_path: 'team/app',
          issue_iid: 1,
          title: 'Issue',
          web_url: 'https://example.test/issues/1',
          state: 'open',
          labels: [],
          status: 'DRAFT',
        },
      ],
      repos: [],
      providers: [],
    })
    useIssuesStore.getState().setImportOpen(true)

    useIssueDetailStore.getState().applyLoadedData(issuePlan, [], 'plan-1')

    expect(useIssuesStore.getState().issues).toHaveLength(1)
    expect(useIssuesStore.getState().importOpen).toBe(true)
    expect(useIssueDetailStore.getState().plan?.id).toBe('plan-1')
    expect(useIssueDetailStore.getState().loadedIssueId).toBe('plan-1')

    useIssuesStore.getState().reset()
    useIssueDetailStore.getState().reset()

    expect(useIssuesStore.getState().issues).toHaveLength(0)
    expect(useIssuesStore.getState().importOpen).toBe(false)
    expect(useIssueDetailStore.getState().plan).toBeNull()
    expect(useIssueDetailStore.getState().loadedIssueId).toBeNull()
  })

  it('repository stores isolate list and detail state', () => {
    useReposStore.getState().initialize('github', 'connected')
    useReposStore.getState().setScanOpen(true)
    useReposStore.getState().setCandidates([
      {
        provider: 'github',
        provider_project_id: 'repo-1',
        project_path: 'team/app',
        name: 'app',
        web_url: 'https://example.test/team/app',
        clone_url: 'https://example.test/team/app.git',
        default_branch: 'main',
        description: '',
        registered: false,
        purposes: ['issue'],
        selected: true,
      },
    ])

    useRepositoryDetailStore.getState().setTab('pulls')
    useRepositoryDetailStore.getState().setLoadedRepoId('repo-1')
    useRepositoryDetailStore.getState().setDrawerOpen(true)

    expect(useReposStore.getState().scanOpen).toBe(true)
    expect(useReposStore.getState().candidates).toHaveLength(1)
    expect(useRepositoryDetailStore.getState().tab).toBe('pulls')
    expect(useRepositoryDetailStore.getState().drawerOpen).toBe(true)

    useReposStore.getState().reset()
    useRepositoryDetailStore.getState().reset()

    expect(useReposStore.getState().scanOpen).toBe(false)
    expect(useReposStore.getState().candidates).toHaveLength(0)
    expect(useRepositoryDetailStore.getState().tab).toBe('issues')
    expect(useRepositoryDetailStore.getState().drawerOpen).toBe(false)
  })

  it('models, settings, workbench, and login stores reset cleanly', () => {
    useModelsStore.getState().setBaseUrl('https://llm.example.test/v1')
    useModelsStore.getState().setAvailableModels(['model-a'])
    useSettingsStore.getState().initialize('', 'GitHub 已连接')
    useSettingsStore.getState().setSigningOut(true)
    useWorkbenchStore.getState().appendMessages([
      {
        id: 'message-1',
        role: 'user',
        content: 'hello',
        createdAt: '2026-12-11T08:00:00Z',
        mode: 'default',
        approvalPolicy: 'ask',
        contexts: [],
        attachments: [],
      },
    ])
    useLoginStore.getState().switchMode('register')
    useLoginStore.getState().setError('auth failed')

    expect(useModelsStore.getState().availableModels).toEqual(['model-a'])
    expect(useSettingsStore.getState().notice).toBe('GitHub 已连接')
    expect(useWorkbenchStore.getState().messages).toHaveLength(1)
    expect(useLoginStore.getState().mode).toBe('register')

    useModelsStore.getState().reset()
    useSettingsStore.getState().reset()
    useWorkbenchStore.getState().reset()
    useLoginStore.getState().reset()

    expect(useModelsStore.getState().baseUrl).toBe('')
    expect(useModelsStore.getState().availableModels).toHaveLength(0)
    expect(useSettingsStore.getState().notice).toBe('')
    expect(useSettingsStore.getState().signingOut).toBe(false)
    expect(useWorkbenchStore.getState().messages).toHaveLength(0)
    expect(useLoginStore.getState().mode).toBe('login')
    expect(useLoginStore.getState().error).toBe('')
  })
})
