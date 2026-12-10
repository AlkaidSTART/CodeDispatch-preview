import { createMemoryHistory } from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from './App'
import { createAppRouter } from './router'
import { useUiStore } from './stores/uiStore'

function renderAtPath(initialPath: string) {
  const history = createMemoryHistory({
    initialEntries: [initialPath],
  })
  const testRouter = createAppRouter(history)
  return render(<App router={testRouter} />)
}

beforeEach(() => {
  useUiStore.getState().reset()
})

test('redirects / to /inbox and renders all 5 sidebar navigation items', async () => {
  renderAtPath('/')

  expect(
    await screen.findByRole('heading', { name: '待办中心' }),
  ).toBeInTheDocument()

  const nav = screen.getByRole('navigation', { name: '主导航' })
  for (const label of [
    '待办中心',
    '任务编排',
    '执行监控',
    '业务仓库',
    '系统设置',
  ]) {
    expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
  }

  expect(within(nav).getByRole('link', { name: '待办中心' })).toHaveAttribute(
    'aria-current',
    'page',
  )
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
  const user = userEvent.setup()
  renderAtPath('/issues')

  await screen.findByRole('heading', { name: '任务编排' })
  await user.click(screen.getByRole('link', { name: '预览详情页骨架' }))

  expect(
    await screen.findByRole('heading', { name: 'Issue #101' }),
  ).toBeInTheDocument()

  const nav = screen.getByRole('navigation', { name: '主导航' })
  expect(within(nav).getByRole('link', { name: '任务编排' })).toHaveAttribute(
    'aria-current',
    'page',
  )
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

test('renders standalone login route without the sidebar', async () => {
  renderAtPath('/login')

  expect(
    await screen.findByRole('heading', { name: '登录 CodeDispatch' }),
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('navigation', { name: '主导航' }),
  ).not.toBeInTheDocument()
})
