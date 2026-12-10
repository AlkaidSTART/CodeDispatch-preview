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

afterEach(() => vi.restoreAllMocks())

test('imports a GitHub Issue from a registered source repository', async () => {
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
                kind: 'issue',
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

test('registers a Gitee target repository with its platform and repository kind', async () => {
  const user = userEvent.setup()
  let registered: unknown
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/repos') && init?.method === 'POST') {
        registered = JSON.parse(String(init.body)) as unknown
        return Response.json(
          { code: 0, data: { id: 'repo-gitee' } },
          { status: 201 },
        )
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
  await user.click(screen.getByRole('button', { name: '登记仓库' }))
  await user.selectOptions(screen.getByLabelText('平台'), 'gitee')
  await user.selectOptions(screen.getByLabelText('仓库用途'), 'business')
  await user.type(screen.getByLabelText('项目路径'), 'team/web')
  await user.type(
    screen.getByLabelText('技术栈（逗号分隔）'),
    'React, TypeScript',
  )
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: '登记仓库',
    }),
  )

  expect(registered).toEqual({
    provider: 'gitee',
    kind: 'business',
    project_path: 'team/web',
    description: '',
    tech_stack: ['React', 'TypeScript'],
  })
  expect(fetchMock).toHaveBeenCalled()
})
