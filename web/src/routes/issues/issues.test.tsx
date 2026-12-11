import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { renderAtPath } from '../../test/renderApp'

const providers = [
  { provider: 'gitlab', name: 'GitLab', configured: true, connected: true },
  { provider: 'github', name: 'GitHub', configured: true, connected: true },
  { provider: 'gitee', name: 'Gitee', configured: true, connected: true },
]

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

test('scans and registers selected GitHub Issues from an issue repository', async () => {
  const user = userEvent.setup()
  let imported: unknown
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/issues/refresh-state') && init?.method === 'POST') {
        return Response.json({
          code: 0,
          data: { checked: 0, updated: 0, failed: 0 },
        })
      }
      if (
        url.endsWith('/repos/repo-1/issues/import') &&
        init?.method === 'POST'
      ) {
        imported = JSON.parse(String(init.body)) as unknown
        return Response.json({
          code: 0,
          data: { items: [], created: 1, updated: 0 },
        })
      }
      if (url.includes('/repos/repo-1/issues?page=1&per_page=20')) {
        return Response.json({
          code: 0,
          data: {
            items: [
              {
                number: 42,
                title: 'Fix repository scan',
                state: 'open',
                author: 'octocat',
                web_url: 'https://github.test/team/issues/issues/42',
                updated_at: '2026-12-11T08:00:00Z',
                imported: false,
              },
              {
                number: 43,
                title: 'Already registered',
                state: 'open',
                author: 'hubot',
                web_url: 'https://github.test/team/issues/issues/43',
                updated_at: '2026-12-10T08:00:00Z',
                imported: true,
              },
            ],
            page: 1,
            per_page: 20,
            has_more: false,
          },
        })
      }
      if (url.endsWith('/issues')) {
        return Response.json({ code: 0, data: { items: [] } })
      }
      if (url.endsWith('/repos')) {
        return Response.json({
          code: 0,
          data: {
            items: [
              {
                id: 'repo-1',
                provider: 'github',
                kind: 'business',
                purposes: ['issue', 'business'],
                project_path: 'team/issues',
                name: 'issues',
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

  renderAtPath('/issues')
  await screen.findByRole('heading', { name: '任务编排' })
  expect(
    screen.queryByRole('heading', { name: '当前能力边界' }),
  ).not.toBeInTheDocument()
  expect(screen.queryByText(/本阶段可读取三平台 Issue/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '导入 Issue' }))
  await user.selectOptions(screen.getByLabelText('来源平台'), 'github')
  await user.selectOptions(screen.getByLabelText('Issue 仓库'), 'repo-1')
  await user.click(screen.getByRole('button', { name: '扫描 Issue' }))

  await screen.findByText('Fix repository scan')
  expect(
    screen.getByRole('checkbox', { name: '选择 Issue #43' }),
  ).toBeDisabled()
  await user.click(screen.getByRole('checkbox', { name: '选择 Issue #42' }))
  await user.click(screen.getByRole('button', { name: '登记选中 (1)' }))

  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  )

  expect(imported).toEqual({
    issue_iids: [42],
  })
  expect(
    screen.getByText('Issue 登记完成：新增 1 个，更新 0 个'),
  ).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalled()
})

test('truncates long paths/titles with tooltips and constrains modal height', async () => {
  const user = userEvent.setup()
  const longPath =
    'enterprise-org/platform-engineering/deeply-nested/subgroup/issue-tracker'
  const longTitle =
    'Support multi-region cross-platform workflow orchestration without horizontal overflow in narrow containers'

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (url.includes('/issues/refresh-state') && init?.method === 'POST') {
      return Response.json({
        code: 0,
        data: { checked: 0, updated: 0, failed: 0 },
      })
    }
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
              state: 'open',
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
  expect(screen.getByText('Issue：开放')).toBeInTheDocument()
  expect(screen.getByText('编排：待拆分')).toBeInTheDocument()

  const mainEl = screen.getByRole('main')
  expect(mainEl).toHaveClass('min-w-0', 'overflow-x-hidden')

  await user.click(screen.getByRole('button', { name: '导入 Issue' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveClass('max-h-[calc(100vh-2rem)]', 'overflow-y-auto')
})

test('reloads Issues once when page-open source-state refresh changes a record', async () => {
  let issueLoads = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (url.includes('/issues/refresh-state') && init?.method === 'POST') {
      return Response.json({
        code: 0,
        data: { checked: 1, updated: 1, failed: 0 },
      })
    }
    if (url.endsWith('/issues')) {
      issueLoads += 1
      return Response.json({
        code: 0,
        data: {
          items: [
            {
              id: 'issue-state',
              provider: 'github',
              project_path: 'team/issues',
              issue_iid: 8,
              title: 'Source state refresh',
              web_url: 'https://github.test/team/issues/issues/8',
              state: issueLoads === 1 ? 'open' : 'closed',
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

  expect(await screen.findByText('Issue：已关闭')).toBeInTheDocument()
  expect(screen.getByText('来源状态已同步：更新 1 个')).toBeInTheDocument()
  expect(issueLoads).toBe(2)
})
