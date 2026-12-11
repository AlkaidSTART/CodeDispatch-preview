import { Link } from '@tanstack/react-router'
import { ArrowUpRightIcon } from '@phosphor-icons/react'
import { stateLabel } from '../../repos/model'
import { planStatusLabel } from '../model'
import { getIssueStateTone, getPlanStatusTone, getProviderTone } from '../theme'
import type { Issue } from '../types'

const PROVIDER_NAMES: Record<string, string> = {
  gitlab: 'GitLab',
  github: 'GitHub',
  gitee: 'Gitee',
}

interface IssueListProps {
  issues: Issue[]
}

export function IssueList({ issues }: IssueListProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
      <div className="border-b border-neutral-100 bg-[#FAFAFA] px-6 py-3 text-[12px] font-medium text-neutral-500">
        已导入的母 Issue
      </div>
      {issues.length ? (
        <div className="divide-y divide-neutral-100">
          {issues.map((issue) => {
            const providerTone = getProviderTone(issue.provider)
            const issueStateTone = getIssueStateTone(issue.state)
            const planStatusTone = getPlanStatusTone(issue.status)

            return (
              <div
                key={issue.id}
                className="flex flex-col justify-between gap-3 px-6 py-4 transition-colors hover:bg-neutral-50/60 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[10.5px] font-medium ${providerTone.badge}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${providerTone.dot}`}
                      />
                      {PROVIDER_NAMES[issue.provider] ?? issue.provider}
                    </span>
                    <span
                      title={`${issue.project_path} #${issue.issue_iid}`}
                      className="min-w-0 truncate font-mono text-[11px] text-neutral-400"
                    >
                      {issue.project_path} #{issue.issue_iid}
                    </span>
                  </div>
                  <Link
                    to="/issues/$issueId"
                    params={{ issueId: issue.id }}
                    title={issue.title}
                    className="mt-1.5 block truncate text-[13.5px] font-medium text-neutral-900 hover:underline"
                  >
                    {issue.title}
                  </Link>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                  <span
                    title={`平台 Issue 状态：${issue.state || '未知'}`}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${issueStateTone.badge}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${issueStateTone.dot}`}
                    />
                    Issue：{stateLabel(issue.state)}
                  </span>
                  <span
                    title={`CodeDispatch 编排状态：${issue.status}`}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${planStatusTone.badge}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${planStatusTone.dot}`}
                    />
                    编排：{planStatusLabel(issue.status)}
                  </span>
                  <a
                    href={issue.web_url}
                    target="_blank"
                    rel="noreferrer"
                    title="原平台打开"
                    aria-label="打开来源 Issue"
                    className="shrink-0 text-neutral-400 hover:text-neutral-800"
                  >
                    <ArrowUpRightIcon size={16} />
                  </a>
                  <Link
                    to="/issues/$issueId"
                    params={{ issueId: issue.id }}
                    className="whitespace-nowrap text-[12px] font-medium text-neutral-700 hover:text-neutral-950"
                  >
                    查看编排
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="flex flex-col items-start justify-between gap-4 px-6 py-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[14px] font-medium text-neutral-950">
              尚未导入 Issue
            </p>
            <p className="mt-1 text-[13px] text-neutral-500">
              先在「业务仓库」扫描并登记 Issue 来源仓库，再扫描仓库中的 Open
              Issue 并勾选登记。
            </p>
          </div>
          <Link
            to="/repos"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-neutral-200 px-3 py-1.5 text-[12.5px] font-medium text-neutral-700 hover:bg-neutral-50"
          >
            扫描仓库
            <ArrowUpRightIcon size={14} />
          </Link>
        </div>
      )}
    </section>
  )
}
