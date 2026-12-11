import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { renderAtPath } from '../../../test/renderApp'

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

test('shows live Issue and PR/MR information for a repository', async () => {
  const user = userEvent.setup()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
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
  expect(screen.getByText(/alice/)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: '加载更多 Issue' }))
  expect(await screen.findByText('Add loading state')).toBeInTheDocument()

  await user.click(screen.getByRole('tab', { name: /PR\/MR/ }))
  expect(
    await screen.findByText('Improve repository details'),
  ).toBeInTheDocument()
  expect(screen.getByText(/bob/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /查看 PR\/MR/ })).toHaveAttribute(
    'href',
    'https://github.test/team/web/pull/21',
  )
})
