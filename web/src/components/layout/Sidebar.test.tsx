import { createMemoryHistory } from '@tanstack/react-router'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from '../../App'
import { createAppRouter } from '../../router'
import { useUiStore } from '../../stores/uiStore'

function renderAtPath(initialPath: string) {
  const history = createMemoryHistory({
    initialEntries: [initialPath],
  })
  const testRouter = createAppRouter(history, { authCheck: async () => true })
  return render(<App router={testRouter} />)
}

beforeEach(() => {
  useUiStore.getState().reset()
})

test('tracks shared hover indicator across non-active sidebar nav items and clears on leave', async () => {
  const user = userEvent.setup()
  renderAtPath('/inbox')

  await screen.findByRole('heading', { name: '待办中心' })
  const nav = screen.getByRole('navigation', { name: '主导航' })

  expect(
    within(nav).queryByTestId('sidebar-hover-indicator'),
  ).not.toBeInTheDocument()

  // Hovering the active item should not render a duplicate hover pill
  await user.hover(within(nav).getByRole('link', { name: '待办中心' }))
  expect(
    within(nav).queryByTestId('sidebar-hover-indicator'),
  ).not.toBeInTheDocument()

  // Hovering a non-active item shows the shared hover pill on that item
  await user.hover(within(nav).getByRole('link', { name: '任务编排' }))
  expect(within(nav).getByTestId('sidebar-hover-indicator')).toHaveAttribute(
    'data-hovered-path',
    '/issues',
  )

  // Moving to another nav item moves the shared hover pill
  await user.hover(within(nav).getByRole('link', { name: '系统设置' }))
  expect(within(nav).getByTestId('sidebar-hover-indicator')).toHaveAttribute(
    'data-hovered-path',
    '/settings',
  )

  // Leaving the nav clears the hover pill
  fireEvent.mouseLeave(nav)
  expect(
    within(nav).queryByTestId('sidebar-hover-indicator'),
  ).not.toBeInTheDocument()
})

test('supports keyboard focus hover indicator and collapsed sidebar hover interactions', async () => {
  const user = userEvent.setup()
  renderAtPath('/inbox')

  await screen.findByRole('heading', { name: '待办中心' })
  const nav = screen.getByRole('navigation', { name: '主导航' })

  // Keyboard focus shows indicator, blur outside nav clears it
  const runsLink = within(nav).getByRole('link', { name: '执行监控' })
  fireEvent.focus(runsLink)
  expect(within(nav).getByTestId('sidebar-hover-indicator')).toHaveAttribute(
    'data-hovered-path',
    '/runs',
  )
  fireEvent.blur(nav, { relatedTarget: document.body })
  expect(
    within(nav).queryByTestId('sidebar-hover-indicator'),
  ).not.toBeInTheDocument()

  // Collapse sidebar and verify hover indicator still works on collapsed items
  await user.click(screen.getByRole('button', { name: '收起侧边栏' }))
  expect(useUiStore.getState().sidebarCollapsed).toBe(true)

  const collapsedSettingsLink = within(nav).getByTitle('系统设置')
  await user.hover(collapsedSettingsLink)
  expect(within(nav).getByTestId('sidebar-hover-indicator')).toHaveAttribute(
    'data-hovered-path',
    '/settings',
  )
})
