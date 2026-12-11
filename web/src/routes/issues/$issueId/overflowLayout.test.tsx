import { screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { renderAtPath } from '../../../test/renderApp'

afterEach(() => vi.restoreAllMocks())

test('constrains wave columns and select width against horizontal overflow', async () => {
  const longDesc =
    'Very long issue description '.repeat(20) +
    'https://example.com/very/long/unbroken/url/segment/that/could/overflow'

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url.endsWith('/issues/202/refresh-state')) {
      return Response.json({
        code: 0,
        message: 'ok',
        data: {
          id: 'plan-202',
          provider: 'gitlab',
          project_path: 'org/deep/nested/project',
          issue_iid: 202,
          title: 'Prevent grid column overflow',
          description: longDesc,
          web_url:
            'https://gitlab.example/org/deep/nested/project/-/issues/202',
          state: 'open',
          status: 'DRAFT',
          workflow_revision: 1,
          updated_at: '2026-12-10T00:00:00Z',
          subtasks: [
            {
              id: 'task-1',
              title: 'Fix wave column',
              prompt: 'Check CSS grid min-width',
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
    if (url.endsWith('/issues/202')) {
      return Response.json({
        code: 0,
        message: 'ok',
        data: {
          id: 'plan-202',
          provider: 'gitlab',
          project_path: 'org/deep/nested/project',
          issue_iid: 202,
          title: 'Prevent grid column overflow',
          description: longDesc,
          web_url:
            'https://gitlab.example/org/deep/nested/project/-/issues/202',
          state: 'open',
          status: 'DRAFT',
          workflow_revision: 1,
          updated_at: '2026-12-10T00:00:00Z',
          subtasks: [
            {
              id: 'task-1',
              title: 'Fix wave column',
              prompt: 'Check CSS grid min-width',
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
    if (url.endsWith('/repos')) {
      return Response.json({
        code: 0,
        message: 'ok',
        data: {
          items: [
            {
              id: 'repo-1',
              provider: 'github',
              name: 'VeryLongRepositoryName',
              project_path: 'enterprise/sub-org/very-long-repository-path-name',
              kind: 'issue',
              purposes: ['business'],
            },
          ],
        },
      })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  renderAtPath('/issues/202')

  const waveColumn = await screen.findByRole('region', { name: '波次 1' })
  expect(waveColumn).toHaveClass('min-w-0', 'overflow-hidden')

  const repoSelect = screen.getByLabelText('目标仓库')
  expect(repoSelect).toHaveClass('min-w-0', 'max-w-full', 'truncate')
})
