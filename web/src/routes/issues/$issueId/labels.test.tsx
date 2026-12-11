import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { renderAtPath } from '../../../test/renderApp'

const basePlan = {
  id: 'plan-101',
  provider: 'github',
  project_path: 'team/issues',
  issue_iid: 101,
  title: 'Editable labels',
  description: '',
  web_url: 'https://github.test/team/issues/issues/101',
  state: 'open',
  labels: ['bug'],
  status: 'DRAFT',
  workflow_revision: 0,
  updated_at: '2026-12-11T08:00:00Z',
  subtasks: [],
}

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

function mockIssueDetail(updatedPlan = basePlan) {
  let submitted: unknown
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/issues/101/refresh-state')) {
        return Response.json({
          code: 0,
          data: { ...basePlan, labels: ['bug'] },
        })
      }
      if (url.endsWith('/issues/plan-101/labels') && init?.method === 'PUT') {
        submitted = JSON.parse(String(init.body)) as unknown
        return Response.json({ code: 0, data: updatedPlan })
      }
      if (url.endsWith('/issues/plan-101/labels')) {
        return Response.json({
          code: 0,
          data: {
            selected: ['bug'],
            available: [
              { name: 'bug', color: '#ff0000', description: 'Defect' },
              {
                name: 'frontend',
                color: '#00ff00',
                description: 'Frontend work',
              },
            ],
          },
        })
      }
      if (url.endsWith('/issues/101')) {
        return Response.json({
          code: 0,
          data: { ...basePlan, labels: ['bug'] },
        })
      }
      if (url.endsWith('/repos')) {
        return Response.json({ code: 0, data: { items: [] } })
      }
      throw new Error(`Unexpected request: ${url}`)
    })
  return { fetchMock, getSubmitted: () => submitted }
}

test('replaces an Issue label set from the detail page', async () => {
  const user = userEvent.setup()
  const { getSubmitted } = mockIssueDetail({
    ...basePlan,
    labels: ['frontend'],
  })

  renderAtPath('/issues/101')
  expect(await screen.findByText('bug')).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: '编辑 Labels' }))

  expect(screen.getByRole('dialog')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: '选择 Label bug' }))
  await user.click(
    screen.getByRole('checkbox', { name: '选择 Label frontend' }),
  )
  await user.click(screen.getByRole('button', { name: '保存 Labels' }))

  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  )
  expect(getSubmitted()).toEqual({ labels: ['frontend'] })
  expect(screen.getByText('frontend')).toBeInTheDocument()
  expect(screen.getByText('Issue Labels 已更新')).toBeInTheDocument()
})

test('cancels label editing without a write request', async () => {
  const user = userEvent.setup()
  const { fetchMock } = mockIssueDetail()

  renderAtPath('/issues/101')
  await screen.findByText('bug')
  await user.click(await screen.findByRole('button', { name: '编辑 Labels' }))
  await user.click(screen.getByRole('button', { name: '取消' }))

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(
    fetchMock.mock.calls.some(
      ([input, init]) =>
        String(input).endsWith('/issues/plan-101/labels') &&
        (init as RequestInit | undefined)?.method === 'PUT',
    ),
  ).toBe(false)
})
