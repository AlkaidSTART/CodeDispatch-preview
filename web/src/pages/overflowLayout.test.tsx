import { createMemoryHistory } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from '../App'
import { createAppRouter } from '../router'

function renderAtPath(initialPath: string) {
  const history = createMemoryHistory({ initialEntries: [initialPath] })
  return render(
    <App router={createAppRouter(history, { authCheck: async () => true })} />,
  )
}

const providers = [
  { provider: 'gitlab', name: 'GitLab', configured: true, connected: true },
  { provider: 'github', name: 'GitHub', configured: true, connected: true },
  { provider: 'gitee', name: 'Gitee', configured: true, connected: true },
]

afterEach(() => vi.restoreAllMocks())

test('IssuesPage truncates long paths/titles with tooltips and constrains modal height', async () => {
  const user = userEvent.setup()
  const longPath =
    'enterprise-org/platform-engineering/deeply-nested/subgroup/issue-tracker'
  const longTitle =
    'Support multi-region cross-platform workflow orchestration without horizontal overflow in narrow containers'

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url.endsWith('/issues')) {
      return Response.json({
        code: 0,
        data: {
          items: [
            {
              id: 'issue-long',
              provider: 'gitlab',
              project_path: longPath,
              issue_iid: 404,
              title: longTitle,
              web_url: 'https://gitlab.example/issues/404',
              status: 'DRAFT',
            },
          ],
        },
      })
    }
    if (url.endsWith('/repos')) {
      return Response.json({ code: 0, data: { items: [] } })
    }
    if (url.endsWith('/settings')) {
      return Response.json({ code: 0, data: { providers } })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  renderAtPath('/issues')

  const pathEl = await screen.findByText(`${longPath} #404`)
  expect(pathEl).toHaveClass('truncate', 'min-w-0')
  expect(pathEl).toHaveAttribute('title', `${longPath} #404`)

  const titleEl = screen.getByText(longTitle)
  expect(titleEl).toHaveClass('truncate')
  expect(titleEl).toHaveAttribute('title', longTitle)

  const mainEl = screen.getByRole('main')
  expect(mainEl).toHaveClass('min-w-0', 'overflow-x-hidden')

  await user.click(screen.getByRole('button', { name: '导入 Issue' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveClass('max-h-[calc(100vh-2rem)]', 'overflow-y-auto')
})

test('ReposPage truncates long repo names/paths and constrains register modal height', async () => {
  const user = userEvent.setup()
  const longName = 'super-long-repository-display-name-for-overflow-check'
  const longPath =
    'enterprise-group/core-services/frontend-monorepo/codedispatch-web'

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url.includes('/repos/candidates?provider=')) {
      return Response.json({ code: 0, data: { items: [] } })
    }
    if (url.endsWith('/repos')) {
      return Response.json({
        code: 0,
        data: {
          items: [
            {
              id: 'repo-long',
              provider: 'github',
              kind: 'issue',
              purposes: ['issue', 'business'],
              project_path: longPath,
              name: longName,
              web_url: 'https://github.example/repo',
              default_branch: 'main',
              description: 'Long description for overflow verification',
              tech_stack: ['React'],
            },
          ],
        },
      })
    }
    if (url.endsWith('/settings')) {
      return Response.json({ code: 0, data: { providers } })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  renderAtPath('/repos')

  const nameEl = await screen.findByText(longName)
  expect(nameEl).toHaveClass('truncate', 'min-w-0')
  expect(nameEl).toHaveAttribute('title', longName)

  const pathEl = screen.getByText(`${longPath} · main`)
  expect(pathEl).toHaveClass('truncate')
  expect(pathEl).toHaveAttribute('title', `${longPath} · main`)

  await user.click(screen.getByRole('button', { name: '扫描仓库' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveClass('max-h-[calc(100vh-2rem)]', 'overflow-y-auto')
})

test('IssueDetailPage constrains wave columns and select width against horizontal overflow', async () => {
  const longDesc =
    'Very long issue description '.repeat(20) +
    'https://example.com/very/long/unbroken/url/segment/that/could/overflow'

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url.endsWith('/issues/202')) {
      return Response.json({
        code: 0,
        message: 'ok',
        data: {
          id: 'plan-202',
          provider: 'gitlab',
          project_path: 'org/deep/nested/project',
          issue_iid: 202,
          title: 'Prevent grid column overflow',
          description: longDesc,
          web_url:
            'https://gitlab.example/org/deep/nested/project/-/issues/202',
          status: 'DRAFT',
          workflow_revision: 1,
          updated_at: '2026-12-10T00:00:00Z',
          subtasks: [
            {
              id: 'task-1',
              title: 'Fix wave column',
              prompt: 'Check CSS grid min-width',
              repository_id: 'repo-1',
              repository_name: 'Portal',
              execution_wave: 1,
              sort_order: 0,
              status: 'QUEUED',
            },
          ],
        },
      })
    }
    if (url.endsWith('/repos')) {
      return Response.json({
        code: 0,
        message: 'ok',
        data: {
          items: [
            {
              id: 'repo-1',
              provider: 'github',
              name: 'VeryLongRepositoryName',
              project_path: 'enterprise/sub-org/very-long-repository-path-name',
              kind: 'issue',
              purposes: ['business'],
            },
          ],
        },
      })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  renderAtPath('/issues/202')

  const waveColumn = await screen.findByRole('region', { name: '波次 1' })
  expect(waveColumn).toHaveClass('min-w-0', 'overflow-hidden')

  const repoSelect = screen.getByLabelText('目标仓库')
  expect(repoSelect).toHaveClass('min-w-0', 'max-w-full', 'truncate')
})
