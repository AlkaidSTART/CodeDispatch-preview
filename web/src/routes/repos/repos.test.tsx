import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { renderAtPath } from '../../test/renderApp'

const providers = [
  { provider: 'gitlab', name: 'GitLab', configured: true, connected: true },
  { provider: 'github', name: 'GitHub', configured: true, connected: true },
  { provider: 'gitee', name: 'Gitee', configured: true, connected: true },
]

const registeredRepository = {
  id: 'repo-delete',
  provider: 'github',
  kind: 'issue',
  purposes: ['issue', 'business'],
  project_path: 'team/delete-repo',
  name: 'delete-repo',
  web_url: 'https://github.example/team/delete-repo',
  default_branch: 'main',
  description: 'Repository used to verify the delete flow',
  tech_stack: [],
}

function mockRepositoryPage(deleteResponse: () => Response) {
  let deleteRequests = 0
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/repos/repo-delete') && init?.method === 'DELETE') {
        deleteRequests += 1
        return deleteResponse()
      }
      if (url.endsWith('/repos')) {
        return Response.json({
          code: 0,
          data: { items: [registeredRepository] },
        })
      }
      if (url.endsWith('/settings')) {
        return Response.json({ code: 0, data: { providers } })
      }
      throw new Error(`Unexpected request: ${url}`)
    })

  return {
    fetchMock,
    getDeleteRequests: () => deleteRequests,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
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

test('truncates long repo names/paths and constrains register modal height', async () => {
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

test('cancels repository deletion without sending a request', async () => {
  const user = userEvent.setup()
  const { getDeleteRequests } = mockRepositoryPage(() =>
    Response.json({ code: 0, data: { deleted: true } }),
  )

  renderAtPath('/repos')

  await user.click(
    await screen.findByRole('button', { name: '删除仓库 delete-repo' }),
  )
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(
    screen.getByText(/已有 Issue、任务与历史运行数据会保留/),
  ).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: '取消' }))

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: '删除仓库 delete-repo' }),
  ).toBeInTheDocument()
  expect(getDeleteRequests()).toBe(0)
})

test('confirms and removes a registered repository', async () => {
  const user = userEvent.setup()
  const { fetchMock, getDeleteRequests } = mockRepositoryPage(() =>
    Response.json({ code: 0, data: { deleted: true } }),
  )

  renderAtPath('/repos')

  await user.click(
    await screen.findByRole('button', { name: '删除仓库 delete-repo' }),
  )
  await user.click(screen.getByRole('button', { name: '确认删除' }))

  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  )
  expect(
    screen.queryByRole('button', { name: '删除仓库 delete-repo' }),
  ).not.toBeInTheDocument()
  expect(screen.getByText('已删除仓库登记：delete-repo')).toBeInTheDocument()
  expect(getDeleteRequests()).toBe(1)
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/repos/repo-delete',
    expect.objectContaining({ method: 'DELETE', credentials: 'include' }),
  )
})

test('keeps the repository and shows an error when deletion fails', async () => {
  const user = userEvent.setup()
  const { getDeleteRequests } = mockRepositoryPage(() =>
    Response.json(
      { code: 500, message: '仓库正在运行任务，暂时不能删除' },
      { status: 500 },
    ),
  )

  renderAtPath('/repos')

  await user.click(
    await screen.findByRole('button', { name: '删除仓库 delete-repo' }),
  )
  await user.click(screen.getByRole('button', { name: '确认删除' }))

  expect(
    await screen.findByText('仓库正在运行任务，暂时不能删除'),
  ).toBeInTheDocument()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: '删除仓库 delete-repo' }),
  ).toBeInTheDocument()
  expect(getDeleteRequests()).toBe(1)
})
