import { createMemoryHistory } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { createAppRouter } from './router'
import { useUiStore } from './stores/uiStore'

function renderAtPath(
  initialPath: string,
  authCheck: () => Promise<boolean> = async () => true,
) {
  const history = createMemoryHistory({
    initialEntries: [initialPath],
  })
  const testRouter = createAppRouter(history, { authCheck })
  return render(<App router={testRouter} />)
}

beforeEach(() => {
  useUiStore.getState().reset()
})

test('redirects / to /workbench and renders all sidebar navigation items', async () => {
  renderAtPath('/')

  expect(
    await screen.findByRole('heading', { name: 'AI 工作台' }),
  ).toBeInTheDocument()

  const nav = screen.getByRole('navigation', { name: '主导航' })
  for (const label of [
    'AI 工作台',
    '待办中心',
    '任务编排',
    '执行监控',
    '业务仓库',
    '模型网关',
    '系统设置',
  ]) {
    expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
  }

  expect(within(nav).getByRole('link', { name: 'AI 工作台' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  const brandLogos = screen.getAllByRole('img', { name: 'CodeDispatch' })
  expect(brandLogos.length).toBeGreaterThanOrEqual(1)
  for (const logo of brandLogos) {
    expect(logo).toHaveAttribute('src', '/logo.webp')
  }
})

test('navigates across all sidebar routes and updates active state', async () => {
  const user = userEvent.setup()
  renderAtPath('/inbox')

  await screen.findByRole('heading', { name: '待办中心' })
  const nav = screen.getByRole('navigation', { name: '主导航' })

  const routes = [
    { link: '任务编排', heading: '任务编排' },
    { link: '执行监控', heading: '执行监控' },
    { link: '业务仓库', heading: '业务仓库' },
    { link: '系统设置', heading: '系统设置' },
  ]

  for (const route of routes) {
    await user.click(within(nav).getByRole('link', { name: route.link }))
    expect(
      await screen.findByRole('heading', { name: route.heading }),
    ).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: route.link })).toHaveAttribute(
      'aria-current',
      'page',
    )
  }
})

test('opens issue detail route while keeping 任务编排 active in sidebar', async () => {
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/issues/101/refresh-state')) {
        return Response.json({
          code: 0,
          message: 'ok',
          data: {
            id: 'plan-101',
            provider: 'gitlab',
            project_path: 'group/issues',
            issue_iid: 101,
            title: 'Improve customer portal',
            description: '',
            web_url: '',
            state: 'open',
            status: 'DRAFT',
            workflow_revision: 0,
            subtasks: [],
          },
        })
      }
      if (url.endsWith('/issues/101')) {
        return Response.json({
          code: 0,
          message: 'ok',
          data: {
            id: 'plan-101',
            provider: 'gitlab',
            project_path: 'group/issues',
            issue_iid: 101,
            title: 'Improve customer portal',
            description: '',
            web_url: '',
            state: 'open',
            status: 'DRAFT',
            workflow_revision: 0,
            subtasks: [],
          },
        })
      }
      if (url.endsWith('/repos')) {
        return Response.json({ code: 0, message: 'ok', data: { items: [] } })
      }
      throw new Error(`Unexpected request: ${url}`)
    })

  try {
    renderAtPath('/issues/101')
    expect(
      await screen.findByRole('heading', {
        name: '#101 Improve customer portal',
      }),
    ).toBeInTheDocument()

    const nav = screen.getByRole('navigation', { name: '主导航' })
    expect(within(nav).getByRole('link', { name: '任务编排' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  } finally {
    fetchMock.mockRestore()
  }
})

test('toggles sidebar collapsed state via Zustand store', async () => {
  const user = userEvent.setup()
  renderAtPath('/inbox')

  await screen.findByRole('heading', { name: '待办中心' })
  expect(useUiStore.getState().sidebarCollapsed).toBe(false)

  await user.click(screen.getByRole('button', { name: '收起侧边栏' }))
  expect(useUiStore.getState().sidebarCollapsed).toBe(true)

  await user.click(screen.getByRole('button', { name: '展开侧边栏' }))
  expect(useUiStore.getState().sidebarCollapsed).toBe(false)
})

test('renders standalone local login route without the sidebar', async () => {
  const authCheck = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)
  renderAtPath('/login', authCheck)

  expect(
    await screen.findByRole('heading', { name: '登录 CodeDispatch' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'CodeDispatch' })).toHaveAttribute(
    'src',
    '/logo.webp',
  )
  expect(screen.getByLabelText('用户名')).toBeInTheDocument()
  expect(screen.getByLabelText('密码')).toBeInTheDocument()
  expect(
    screen.queryByRole('navigation', { name: '主导航' }),
  ).not.toBeInTheDocument()
  expect(authCheck).not.toHaveBeenCalled()
})

test('redirects unauthenticated protected routes to the login page', async () => {
  const history = createMemoryHistory({ initialEntries: ['/settings'] })
  const testRouter = createAppRouter(history, { authCheck: async () => false })
  render(<App router={testRouter} />)

  expect(
    await screen.findByRole('heading', { name: '登录 CodeDispatch' }),
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('navigation', { name: '主导航' }),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('heading', { name: '系统设置' }),
  ).not.toBeInTheDocument()
  await waitFor(() => {
    expect(testRouter.state.location.pathname).toBe('/login')
    expect(testRouter.state.location.search).toEqual({ auth: 'required' })
  })
})

test('switches to the first-use account form', async () => {
  const user = userEvent.setup()
  renderAtPath('/login')

  const firstUse = await screen.findByRole('button', { name: '首次使用' })
  await user.click(firstUse)
  expect(
    screen.getByRole('heading', { name: '创建 CodeDispatch 账号' }),
  ).toBeInTheDocument()
  expect(screen.getByLabelText('确认密码')).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: '创建账号并登录' }),
  ).toBeInTheDocument()
})

test('logs in with a local username and password', async () => {
  const user = userEvent.setup()
  let submitted: unknown
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/auth/login') && init?.method === 'POST') {
        submitted = JSON.parse(String(init.body)) as unknown
        return Response.json({
          code: 0,
          message: 'ok',
          data: { id: 'user-1', username: 'alice' },
        })
      }
      if (url.endsWith('/llm/config')) {
        return Response.json({
          code: 0,
          message: 'ok',
          data: {
            configured: false,
            source: 'none',
            base_url: '',
            has_api_key: false,
            available_models: [],
            default_model: '',
            split_model: '',
            coding_model: '',
            review_model: '',
          },
        })
      }
      if (url.endsWith('/repos') || url.endsWith('/issues')) {
        return Response.json({ code: 0, message: 'ok', data: { items: [] } })
      }
      throw new Error(`Unexpected request: ${url}`)
    })

  try {
    renderAtPath('/login')
    const form = await screen.findByRole('form', { name: '登录表单' })
    await user.type(within(form).getByLabelText('用户名'), 'alice')
    await user.type(within(form).getByLabelText('密码'), 'correct-horse')
    await user.click(within(form).getByRole('button', { name: '登录' }))

    expect(
      await screen.findByRole('heading', { name: 'AI 工作台' }),
    ).toBeInTheDocument()
    expect(submitted).toEqual({
      username: 'alice',
      password: 'correct-horse',
    })
  } finally {
    fetchMock.mockRestore()
  }
})

test('settings treats all three OAuth providers as integrations, not login', async () => {
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/settings')) {
        return Response.json({
          code: 0,
          message: 'ok',
          data: {
            providers: [
              {
                provider: 'gitlab',
                name: 'GitLab',
                configured: true,
                connected: true,
                account: 'gitlab-user',
              },
              {
                provider: 'github',
                name: 'GitHub',
                configured: true,
                connected: true,
                account: 'github-user',
              },
              {
                provider: 'gitee',
                name: 'Gitee',
                configured: true,
                connected: false,
              },
            ],
            llm: { configured: false },
            policy: {
              max_concurrent_runs: 2,
              run_timeout_seconds: 900,
              auto_retry_count: 2,
            },
          },
        })
      }
      if (url.endsWith('/auth/me')) {
        return Response.json({
          code: 0,
          message: 'ok',
          data: { id: 'user-1', username: 'alice', providers: [] },
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    })

  try {
    renderAtPath('/settings')
    expect(await screen.findByText('@alice')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '重新授权' })).toHaveLength(2)
    expect(
      screen.getByRole('button', { name: '连接 Gitee' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('登录平台')).not.toBeInTheDocument()
  } finally {
    fetchMock.mockRestore()
  }
})

test('loads a workflow plan and lets the user add and save a subtask', async () => {
  const user = userEvent.setup()
  const plan = {
    id: 'plan-101',
    provider: 'gitlab',
    project_path: 'group/issues',
    issue_iid: 101,
    title: 'Improve customer portal',
    description: 'Split this work into repository tasks.',
    web_url: 'https://gitlab.example/group/issues/-/issues/101',
    state: 'open',
    status: 'DRAFT',
    workflow_revision: 0,
    updated_at: '2026-12-10T00:00:00Z',
    subtasks: [],
  }
  let savedBody:
    | {
        expected_revision: number
        subtasks: {
          title: string
          execution_wave: number
          sort_order: number
        }[]
      }
    | undefined
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/issues/101/refresh-state')) {
        return Response.json({ code: 0, message: 'ok', data: plan })
      }
      if (url.endsWith('/issues/101')) {
        return Response.json({ code: 0, message: 'ok', data: plan })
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
                name: 'Portal',
                project_path: 'group/portal',
                kind: 'business',
              },
            ],
          },
        })
      }
      if (url.endsWith('/issues/plan-101/plan') && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as {
          expected_revision: number
          subtasks: {
            title: string
            execution_wave: number
            sort_order: number
          }[]
        }
        savedBody = body
        return Response.json({
          code: 0,
          message: 'ok',
          data: {
            ...plan,
            workflow_revision: 1,
            subtasks: [
              {
                id: 'task-1',
                title: 'Update inbox view',
                prompt: 'Improve inbox',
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
      throw new Error(`Unexpected request: ${url}`)
    })

  try {
    renderAtPath('/issues/101')
    expect(
      await screen.findByRole('heading', {
        name: '#101 Improve customer portal',
      }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '添加子任务' }))
    await user.type(screen.getByLabelText('任务标题'), 'Update inbox view')
    await user.type(screen.getByLabelText('执行 Prompt'), 'Improve inbox')
    await user.selectOptions(screen.getByLabelText('目标仓库'), 'repo-1')
    await user.click(screen.getByRole('button', { name: '保存计划' }))

    expect(savedBody?.expected_revision).toBe(0)
    expect(savedBody?.subtasks).toHaveLength(1)
    expect(savedBody?.subtasks[0]).toMatchObject({
      title: 'Update inbox view',
      execution_wave: 1,
      sort_order: 0,
    })
    expect(await screen.findByText(/拆分计划已保存/)).toBeInTheDocument()
    expect(screen.getByText(/当前操作不会派发任务/)).toBeInTheDocument()
    expect(screen.getByText('计划已保存')).toBeInTheDocument()
  } finally {
    fetchMock.mockRestore()
  }
})
