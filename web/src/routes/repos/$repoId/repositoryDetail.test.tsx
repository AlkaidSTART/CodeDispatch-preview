import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { renderAtPath } from '../../../test/renderApp'

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

test('opens Issue and PR/MR details in-app drawer and supports importing an Issue', async () => {
  const user = userEvent.setup()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (url.endsWith('/repos/repo-1/issues?page=1&per_page=20')) {
      return Response.json({
        code: 0,
        data: {
          items: [
            {
              number: 17,
              title: 'Fix checkout flow',
              state: 'open',
              author: 'alice',
              web_url: 'https://github.test/team/web/issues/17',
              updated_at: '2026-12-11T08:00:00Z',
              imported: true,
            },
          ],
          page: 1,
          per_page: 20,
          has_more: true,
        },
      })
    }
    if (url.endsWith('/repos/repo-1/issues?page=2&per_page=20')) {
      return Response.json({
        code: 0,
        data: {
          items: [
            {
              number: 18,
              title: 'Add loading state',
              state: 'open',
              author: 'carol',
              web_url: 'https://github.test/team/web/issues/18',
              updated_at: '2026-12-10T08:00:00Z',
              imported: false,
            },
          ],
          page: 2,
          per_page: 20,
          has_more: false,
        },
      })
    }
    if (url.endsWith('/repos/repo-1/issues/18')) {
      return Response.json({
        code: 0,
        data: {
          number: 18,
          title: 'Add loading state',
          body: '## 背景\n- 支持抽屉内查看正文',
          state: 'open',
          author: 'carol',
          labels: ['frontend', 'ux'],
          web_url: 'https://github.test/team/web/issues/18',
          created_at: '2026-12-10T07:00:00Z',
          updated_at: '2026-12-10T08:00:00Z',
          imported: false,
          comments: [
            {
              id: 'c-1',
              author: 'alice',
              body: '同意在站内直接查看。',
              created_at: '2026-12-10T09:00:00Z',
              updated_at: '2026-12-10T09:00:00Z',
            },
          ],
        },
      })
    }
    if (
      url.endsWith('/repos/repo-1/issues/import') &&
      init?.method === 'POST'
    ) {
      return Response.json({
        code: 0,
        data: {
          items: [{ id: 'plan-18', issue_iid: 18 }],
          created: 1,
          updated: 0,
        },
      })
    }
    if (url.endsWith('/repos/repo-1/pulls?page=1&per_page=20')) {
      return Response.json({
        code: 0,
        data: {
          items: [
            {
              number: 21,
              title: 'Improve repository details',
              state: 'open',
              author: 'bob',
              web_url: 'https://github.test/team/web/pull/21',
              updated_at: '2026-12-11T09:00:00Z',
            },
          ],
          page: 1,
          per_page: 20,
          has_more: false,
        },
      })
    }
    if (url.endsWith('/repos/repo-1/pulls/21')) {
      return Response.json({
        code: 0,
        data: {
          number: 21,
          title: 'Improve repository details',
          body: '站内展示 PR 说明与分支流向。',
          state: 'open',
          author: 'bob',
          labels: ['enhancement'],
          source_branch: 'feat/in-app-drawer',
          target_branch: 'main',
          draft: false,
          web_url: 'https://github.test/team/web/pull/21',
          created_at: '2026-12-11T08:00:00Z',
          updated_at: '2026-12-11T09:00:00Z',
          comments: [],
        },
      })
    }
    if (url.endsWith('/repos/repo-1')) {
      return Response.json({
        code: 0,
        data: {
          id: 'repo-1',
          provider: 'github',
          purposes: ['issue', 'business'],
          kind: 'business',
          project_path: 'team/web',
          name: 'web',
          web_url: 'https://github.test/team/web',
          clone_url: 'https://github.test/team/web.git',
          default_branch: 'main',
          description: 'Customer portal',
          tech_stack: ['React'],
        },
      })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  renderAtPath('/repos/repo-1')

  expect(await screen.findByText('Fix checkout flow')).toBeInTheDocument()
  expect(screen.getByText('已登记')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: '加载更多 Issue' }))
  expect(await screen.findByText('Add loading state')).toBeInTheDocument()

  await user.click(screen.getByText('Add loading state'))
  const issueDialog = await screen.findByRole('dialog', {
    name: /#18 Add loading state/,
  })
  expect(
    await within(issueDialog).findByText('支持抽屉内查看正文'),
  ).toBeInTheDocument()
  expect(within(issueDialog).getByText('frontend')).toBeInTheDocument()
  expect(
    within(issueDialog).getByText('同意在站内直接查看。'),
  ).toBeInTheDocument()
  expect(
    within(issueDialog).getByRole('link', { name: /原平台打开/ }),
  ).toHaveAttribute('href', 'https://github.test/team/web/issues/18')

  await user.click(
    within(issueDialog).getByRole('button', { name: '登记到编排' }),
  )
  expect(
    await within(issueDialog).findByRole('link', { name: /进入编排/ }),
  ).toHaveAttribute('href', '/issues/plan-18')

  await user.click(within(issueDialog).getByRole('button', { name: '关闭' }))

  await user.click(screen.getByRole('tab', { name: /PR\/MR/ }))
  expect(
    await screen.findByText('Improve repository details'),
  ).toBeInTheDocument()
  await user.click(screen.getByText('Improve repository details'))

  const prDialog = await screen.findByRole('dialog', {
    name: /#21 Improve repository details/,
  })
  expect(
    await within(prDialog).findByText('站内展示 PR 说明与分支流向。'),
  ).toBeInTheDocument()
  expect(within(prDialog).getByText('feat/in-app-drawer')).toBeInTheDocument()
  expect(within(prDialog).getByText('main')).toBeInTheDocument()
  expect(
    within(prDialog).getByRole('link', { name: /原平台打开/ }),
  ).toHaveAttribute('href', 'https://github.test/team/web/pull/21')
})
