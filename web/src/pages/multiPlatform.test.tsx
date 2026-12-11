import { createMemoryHistory } from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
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

test('scans and batch registers repositories with multiple purposes', async () => {
  const user = userEvent.setup()
  let registered: unknown
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/repos/batch') && init?.method === 'POST') {
        registered = JSON.parse(String(init.body)) as unknown
        return Response.json({
          code: 0,
          data: { items: [], created: 1, updated: 0 },
        })
      }
      if (url.includes('/repos/candidates?provider=')) {
        return Response.json({
          code: 0,
          data: {
            items: [
              {
                provider: 'gitee',
                provider_project_id: 'gitee-1',
                project_path: 'team/web',
                name: 'web',
                web_url: 'https://gitee.com/team/web',
                clone_url: 'https://gitee.com/team/web.git',
                default_branch: 'main',
                description: '',
                registered: false,
                purposes: ['issue', 'business'],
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

  renderAtPath('/repos')
  await screen.findByRole('heading', { name: '业务仓库' })
  await user.click(screen.getByRole('button', { name: '扫描仓库' }))
  await screen.findByRole('dialog')
  await user.selectOptions(screen.getByLabelText('扫描平台'), 'gitee')
  await screen.findByText('web')
  await user.click(screen.getByRole('button', { name: /登记选中/ }))

  expect(registered).toEqual({
    provider: 'gitee',
    repositories: [
      {
        project_path: 'team/web',
        purposes: ['issue', 'business'],
      },
    ],
  })
  expect(fetchMock).toHaveBeenCalled()
})

test('automatically scans the provider after OAuth connection', async () => {
  window.history.replaceState(
    {},
    '',
    '/repos?scan=github&connected=github&account=octocat',
  )
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/repos/candidates?provider=github')) {
        return Response.json({
          code: 0,
          data: {
            items: [
              {
                provider: 'github',
                provider_project_id: 'github-auto',
                project_path: 'team/auto',
                name: 'auto-repository',
                web_url: 'https://github.com/team/auto',
                clone_url: 'https://github.com/team/auto.git',
                default_branch: 'main',
                description: '',
                registered: false,
                purposes: ['issue', 'business'],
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

  renderAtPath('/repos')

  expect(await screen.findByText('auto-repository')).toBeInTheDocument()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/repos/candidates?provider=github',
    expect.objectContaining({ credentials: 'include' }),
  )
})
