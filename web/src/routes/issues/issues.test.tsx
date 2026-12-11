import { screen, within } from '@testing-library/react'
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

test('imports a GitHub Issue from a repository with the issue purpose', async () => {
  const user = userEvent.setup()
  let imported: unknown
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/issues/import') && init?.method === 'POST') {
        imported = JSON.parse(String(init.body)) as unknown
        return Response.json(
          { code: 0, data: { id: 'issue-1' } },
          { status: 201 },
        )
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
  await user.click(screen.getByRole('button', { name: '导入 Issue' }))
  await user.selectOptions(screen.getByLabelText('来源平台'), 'github')
  await user.selectOptions(screen.getByLabelText('Issue 仓库'), 'team/issues')
  await user.type(screen.getByLabelText('Issue 编号'), '42')
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: '导入 Issue',
    }),
  )

  expect(imported).toEqual({
    provider: 'github',
    project_path: 'team/issues',
    iid: 42,
  })
  expect(fetchMock).toHaveBeenCalled()
})

test('truncates long paths/titles with tooltips and constrains modal height', async () => {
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
