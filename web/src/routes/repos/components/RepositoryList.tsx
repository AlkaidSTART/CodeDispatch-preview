import {
  ArrowUpRightIcon,
  GitBranchIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { providerName, purposeLabel, repositoryPurposes } from '../model'
import type { Repository } from '../types'

interface RepositoryListProps {
  repositories: Repository[]
  onDelete: (repository: Repository) => void
}

export function RepositoryList({
  repositories,
  onDelete,
}: RepositoryListProps) {
  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-100 bg-[#FAFAFA] px-5 py-3 text-[12px] font-medium text-neutral-600">
          <span>
            已登记仓库{' '}
            <span className="ml-1 text-neutral-400">{repositories.length}</span>
          </span>
          <span className="text-[11.5px] font-normal text-neutral-400">
            重新扫描可更新仓库元数据与用途
          </span>
        </div>
        {repositories.length ? (
          <div className="divide-y divide-neutral-100">
            {repositories.map((repo) => (
              <div
                key={repo.id}
                className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600">
                    <GitBranchIcon size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span
                        title={repo.name}
                        className="min-w-0 truncate text-[13.5px] font-medium text-neutral-900"
                      >
                        {repo.name}
                      </span>
                      <span className="shrink-0 whitespace-nowrap rounded-md border border-neutral-200 px-1.5 py-0.5 text-[10.5px] text-neutral-500">
                        {providerName(repo.provider)}
                      </span>
                      {repositoryPurposes(repo).map((purpose) => (
                        <span
                          key={purpose}
                          className="shrink-0 whitespace-nowrap rounded-md border border-neutral-200 bg-[#FAFAFA] px-1.5 py-0.5 text-[10.5px] text-neutral-500"
                        >
                          {purposeLabel(purpose)}
                        </span>
                      ))}
                    </div>
                    <p
                      title={`${repo.project_path}${repo.default_branch ? ` · ${repo.default_branch}` : ''}`}
                      className="mt-1 truncate font-mono text-[11.5px] text-neutral-500"
                    >
                      {repo.project_path}
                      {repo.default_branch ? ` · ${repo.default_branch}` : ''}
                    </p>
                    {repo.description ? (
                      <p
                        title={repo.description}
                        className="mt-1 line-clamp-1 break-words text-[12px] text-neutral-400"
                      >
                        {repo.description}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                  <Link
                    to="/repos/$repoId"
                    params={{ repoId: repo.id }}
                    className="whitespace-nowrap text-[12px] font-medium text-neutral-700 hover:text-neutral-950"
                  >
                    查看详情
                  </Link>
                  <a
                    href={repo.web_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-medium text-neutral-500 hover:text-neutral-900"
                  >
                    打开仓库
                    <ArrowUpRightIcon size={14} />
                  </a>
                  <button
                    type="button"
                    aria-label={`删除仓库 ${repo.name}`}
                    onClick={() => onDelete(repo)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <TrashIcon size={14} />
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-5 py-7 text-[12.5px] text-neutral-500">
            尚未登记仓库。连接平台后点击“扫描仓库”开始自动发现。
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-neutral-200/80 bg-white px-5 py-4">
        <h2 className="text-[13px] font-medium text-neutral-900">跨平台路由</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">
          来源 Issue 与目标仓库独立选择。例如 GitHub Issue 可拆解到 GitLab 或
          Gitee 代码仓库；当前阶段保存路由与仓库上下文，Agent 写入、PR/MR、CI
          和合并适配在后续阶段启用。
        </p>
      </section>
    </>
  )
}
