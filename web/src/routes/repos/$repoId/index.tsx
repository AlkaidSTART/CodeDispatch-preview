import { useEffect, useRef } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CaretRightIcon,
  GitBranchIcon,
} from '@phosphor-icons/react'
import { useResetStoreOnUnmount } from '../../../lib/useResetStoreOnUnmount'
import { PageContainer } from '../../../components/layout/PageContainer'
import { SourceDetailDrawer } from '../../../components/SourceDetailDrawer'
import { Button, Notice } from '../../../components/ui'
import {
  fetchRepository,
  fetchRepositoryIssueDetail,
  fetchRepositoryIssues,
  fetchRepositoryPullRequestDetail,
  fetchRepositoryPullRequests,
  importRepositoryIssues,
} from '../api'
import {
  formatUpdatedAt,
  providerName,
  repositoryPurposes,
  stateLabel,
} from '../model'
import { useRepositoryDetailStore } from './state/repositoryDetailStore'
import type { RepositoryIssueCandidate, RepositoryPullRequest } from '../types'

export function RepositoryDetailPage() {
  const { repoId } = useParams({ from: '/_app/repos/$repoId' })
  const {
    repository,
    issues,
    pullRequests,
    tab,
    issuePage,
    pullPage,
    hasMoreIssues,
    hasMorePulls,
    loadedRepoId,
    loadingMore,
    error,
    drawerOpen,
    drawerKind,
    drawerLoading,
    drawerError,
    drawerDetail,
    importingIssue,
    setRepository,
    setIssues,
    setPullRequests,
    setTab,
    setIssuePage,
    setPullPage,
    setHasMoreIssues,
    setHasMorePulls,
    setLoadedRepoId,
    setLoadingMore,
    setError,
    setDrawerOpen,
    setDrawerKind,
    setDrawerLoading,
    setDrawerError,
    setDrawerDetail,
    setImportingIssue,
    reset,
  } = useRepositoryDetailStore()
  const activeRef = useResetStoreOnUnmount(reset)
  const detailRequestId = useRef(0)
  const loading = loadedRepoId !== repoId

  useEffect(() => {
    let active = true
    void fetchRepository(repoId)
      .then(async (item) => {
        if (!active) return
        setRepository(item)
        setIssues([])
        setPullRequests([])
        setHasMoreIssues(false)
        setHasMorePulls(false)
        const issueEnabled = repositoryPurposes(item).includes('issue')
        if (!issueEnabled) setTab('pulls')
        const [issueResult, pullResult] = await Promise.allSettled([
          issueEnabled ? fetchRepositoryIssues(repoId, 1) : null,
          fetchRepositoryPullRequests(repoId, 1),
        ])
        if (!active) return
        const messages: string[] = []
        if (issueResult.status === 'fulfilled' && issueResult.value) {
          setIssues(issueResult.value.items)
          setHasMoreIssues(issueResult.value.has_more)
          setIssuePage(issueResult.value.page)
        } else if (issueResult.status === 'rejected') {
          messages.push(
            issueResult.reason instanceof Error
              ? issueResult.reason.message
              : '读取仓库 Issue 失败',
          )
        }
        if (pullResult.status === 'fulfilled') {
          setPullRequests(pullResult.value.items)
          setHasMorePulls(pullResult.value.has_more)
          setPullPage(pullResult.value.page)
        } else {
          messages.push(
            pullResult.reason instanceof Error
              ? pullResult.reason.message
              : '读取仓库 PR/MR 失败',
          )
        }
        if (messages.length) setError(messages.join('；'))
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : '读取仓库详情失败',
          )
        }
      })
      .finally(() => {
        if (active) setLoadedRepoId(repoId)
      })
    return () => {
      active = false
    }
  }, [
    repoId,
    setError,
    setHasMoreIssues,
    setHasMorePulls,
    setIssuePage,
    setIssues,
    setLoadedRepoId,
    setPullPage,
    setPullRequests,
    setRepository,
    setTab,
  ])

  async function loadMoreIssues() {
    setLoadingMore(true)
    setError('')
    try {
      const result = await fetchRepositoryIssues(repoId, issuePage + 1)
      if (!activeRef.current) return
      setIssues((current) => [...current, ...result.items])
      setIssuePage(result.page)
      setHasMoreIssues(result.has_more)
    } catch (reason) {
      if (activeRef.current) {
        setError(
          reason instanceof Error ? reason.message : '加载更多 Issue 失败',
        )
      }
    } finally {
      if (activeRef.current) setLoadingMore(false)
    }
  }

  async function loadMorePulls() {
    setLoadingMore(true)
    setError('')
    try {
      const result = await fetchRepositoryPullRequests(repoId, pullPage + 1)
      if (!activeRef.current) return
      setPullRequests((current) => [...current, ...result.items])
      setPullPage(result.page)
      setHasMorePulls(result.has_more)
    } catch (reason) {
      if (activeRef.current) {
        setError(
          reason instanceof Error ? reason.message : '加载更多 PR/MR 失败',
        )
      }
    } finally {
      if (activeRef.current) setLoadingMore(false)
    }
  }

  async function openIssueDetail(issue: RepositoryIssueCandidate) {
    const requestId = ++detailRequestId.current
    setDrawerKind('issue')
    setDrawerOpen(true)
    setDrawerLoading(true)
    setDrawerError('')
    setDrawerDetail({
      number: issue.number,
      title: issue.title,
      body: '',
      state: issue.state,
      author: issue.author,
      labels: [],
      web_url: issue.web_url,
      created_at: '',
      updated_at: issue.updated_at,
      imported: issue.imported,
      comments: [],
    })
    try {
      const detail = await fetchRepositoryIssueDetail(repoId, issue.number)
      if (detailRequestId.current !== requestId || !activeRef.current) return
      setDrawerDetail(detail)
    } catch (reason) {
      if (detailRequestId.current !== requestId || !activeRef.current) return
      setDrawerError(
        reason instanceof Error ? reason.message : '读取 Issue 详情失败',
      )
    } finally {
      if (detailRequestId.current === requestId && activeRef.current) {
        setDrawerLoading(false)
      }
    }
  }

  async function openPullDetail(pullRequest: RepositoryPullRequest) {
    const requestId = ++detailRequestId.current
    setDrawerKind('pull')
    setDrawerOpen(true)
    setDrawerLoading(true)
    setDrawerError('')
    setDrawerDetail({
      number: pullRequest.number,
      title: pullRequest.title,
      body: '',
      state: pullRequest.state,
      author: pullRequest.author,
      labels: [],
      web_url: pullRequest.web_url,
      created_at: '',
      updated_at: pullRequest.updated_at,
      comments: [],
    })
    try {
      const detail = await fetchRepositoryPullRequestDetail(
        repoId,
        pullRequest.number,
      )
      if (detailRequestId.current !== requestId || !activeRef.current) return
      setDrawerDetail(detail)
    } catch (reason) {
      if (detailRequestId.current !== requestId || !activeRef.current) return
      setDrawerError(
        reason instanceof Error ? reason.message : '读取 PR/MR 详情失败',
      )
    } finally {
      if (detailRequestId.current === requestId && activeRef.current) {
        setDrawerLoading(false)
      }
    }
  }

  async function importSelectedIssue() {
    if (!drawerDetail || drawerKind !== 'issue') return
    const targetNumber = drawerDetail.number
    setImportingIssue(true)
    setDrawerError('')
    try {
      const result = await importRepositoryIssues(repoId, [targetNumber])
      if (!activeRef.current) return
      const importedPlan = result.items?.find(
        (item) => item.issue_iid === targetNumber,
      )
      setIssues((current) =>
        current.map((item) =>
          item.number === targetNumber ? { ...item, imported: true } : item,
        ),
      )
      setDrawerDetail((current) =>
        current && current.number === targetNumber
          ? {
              ...current,
              imported: true,
              issue_plan_id: importedPlan?.id ?? current.issue_plan_id,
            }
          : current,
      )
    } catch (reason) {
      if (activeRef.current) {
        setDrawerError(
          reason instanceof Error ? reason.message : '登记 Issue 到编排失败',
        )
      }
    } finally {
      if (activeRef.current) setImportingIssue(false)
    }
  }

  const issueEnabled = repository
    ? repositoryPurposes(repository).includes('issue')
    : false

  return (
    <PageContainer
      title={repository?.name ?? '仓库详情'}
      badge={repository ? providerName(repository.provider) : undefined}
      description={
        repository
          ? `${repository.project_path}${repository.description ? ` · ${repository.description}` : ''}`
          : '查看仓库内的 Open Issue 与 PR/MR。'
      }
      actions={
        <>
          <Link
            to="/repos"
            className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <ArrowLeftIcon size={14} />
            返回仓库列表
          </Link>
          {repository?.web_url ? (
            <a
              href={repository.web_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-neutral-950 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-neutral-800"
            >
              打开原仓库
              <ArrowUpRightIcon size={14} />
            </a>
          ) : null}
        </>
      }
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {loading ? (
        <p className="rounded-2xl border border-neutral-200 bg-white px-5 py-7 text-[12.5px] text-neutral-500">
          正在从代码平台读取仓库数据…
        </p>
      ) : repository ? (
        <>
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-[#FAFAFA] text-neutral-600">
                <GitBranchIcon size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-[12px] text-neutral-500">
                  {repository.project_path}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-neutral-500">
                  <span className="rounded-md border border-neutral-200 px-2 py-0.5">
                    {providerName(repository.provider)}
                  </span>
                  {repository.default_branch ? (
                    <span className="rounded-md border border-neutral-200 px-2 py-0.5">
                      默认分支 {repository.default_branch}
                    </span>
                  ) : null}
                  {repositoryPurposes(repository).map((purpose) => (
                    <span
                      key={purpose}
                      className="rounded-md border border-neutral-200 bg-[#FAFAFA] px-2 py-0.5"
                    >
                      {purpose === 'issue' ? 'Issue 来源' : 'Agent 目标'}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <div
            role="tablist"
            aria-label="仓库内容"
            className="flex w-fit items-center gap-1 rounded-xl border border-neutral-200 bg-[#FAFAFA] p-1"
          >
            {issueEnabled ? (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'issues'}
                onClick={() => setTab('issues')}
                className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${tab === 'issues' ? 'bg-white text-neutral-950 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'}`}
              >
                Issues{' '}
                <span className="ml-1 text-neutral-400">{issues.length}</span>
              </button>
            ) : null}
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'pulls'}
              onClick={() => setTab('pulls')}
              className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${tab === 'pulls' ? 'bg-white text-neutral-950 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'}`}
            >
              PR/MR{' '}
              <span className="ml-1 text-neutral-400">
                {pullRequests.length}
              </span>
            </button>
          </div>

          {tab === 'issues' && issueEnabled ? (
            <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
              <div className="border-b border-neutral-100 bg-[#FAFAFA] px-5 py-3 text-[12px] font-medium text-neutral-600">
                Open Issues
              </div>
              {issues.length ? (
                <div className="divide-y divide-neutral-100">
                  {issues.map((issue) => (
                    <div
                      key={issue.number}
                      className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-neutral-50/70 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <button
                        type="button"
                        onClick={() => void openIssueDetail(issue)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 font-mono text-[11px] text-neutral-400">
                            #{issue.number}
                          </span>
                          <span
                            title={issue.title}
                            className="min-w-0 truncate text-[13.5px] font-medium text-neutral-900 hover:underline"
                          >
                            {issue.title}
                          </span>
                          {issue.imported ? (
                            <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700">
                              已登记
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11.5px] text-neutral-500">
                          {stateLabel(issue.state)} ·{' '}
                          {issue.author || '未知作者'} · 更新于{' '}
                          {formatUpdatedAt(issue.updated_at)}
                        </p>
                        {issue.labels?.length ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {issue.labels.map((label) => (
                              <span
                                key={label}
                                className="rounded-full border border-neutral-200 bg-[#FAFAFA] px-2 py-0.5 text-[10.5px] text-neutral-600"
                              >
                                {label}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        onClick={() => void openIssueDetail(issue)}
                        className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-neutral-600 hover:text-neutral-950"
                      >
                        查看详情
                        <CaretRightIcon size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="px-5 py-7 text-[12.5px] text-neutral-500">
                  当前没有可读取的 Open Issue。
                </p>
              )}
              {hasMoreIssues ? (
                <div className="border-t border-neutral-100 px-5 py-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={loadingMore}
                    onClick={() => void loadMoreIssues()}
                  >
                    {loadingMore ? '加载中…' : '加载更多 Issue'}
                  </Button>
                </div>
              ) : null}
            </section>
          ) : (
            <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
              <div className="border-b border-neutral-100 bg-[#FAFAFA] px-5 py-3 text-[12px] font-medium text-neutral-600">
                Open PR / MR
              </div>
              {pullRequests.length ? (
                <div className="divide-y divide-neutral-100">
                  {pullRequests.map((pullRequest) => (
                    <div
                      key={pullRequest.number}
                      className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-neutral-50/70 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <button
                        type="button"
                        onClick={() => void openPullDetail(pullRequest)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 font-mono text-[11px] text-neutral-400">
                            #{pullRequest.number}
                          </span>
                          <span
                            title={pullRequest.title}
                            className="min-w-0 truncate text-[13.5px] font-medium text-neutral-900 hover:underline"
                          >
                            {pullRequest.title}
                          </span>
                        </div>
                        <p className="mt-1 text-[11.5px] text-neutral-500">
                          {stateLabel(pullRequest.state)} ·{' '}
                          {pullRequest.author || '未知作者'} · 更新于{' '}
                          {formatUpdatedAt(pullRequest.updated_at)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void openPullDetail(pullRequest)}
                        className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-neutral-600 hover:text-neutral-950"
                      >
                        查看详情
                        <CaretRightIcon size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="px-5 py-7 text-[12.5px] text-neutral-500">
                  当前没有可读取的 Open PR/MR。
                </p>
              )}
              {hasMorePulls ? (
                <div className="border-t border-neutral-100 px-5 py-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={loadingMore}
                    onClick={() => void loadMorePulls()}
                  >
                    {loadingMore ? '加载中…' : '加载更多 PR/MR'}
                  </Button>
                </div>
              ) : null}
            </section>
          )}
        </>
      ) : null}
      <SourceDetailDrawer
        open={drawerOpen}
        kind={drawerKind}
        loading={drawerLoading}
        error={drawerError}
        detail={drawerDetail}
        importing={importingIssue}
        onImport={() => void importSelectedIssue()}
        onClose={() => setDrawerOpen(false)}
      />
    </PageContainer>
  )
}
