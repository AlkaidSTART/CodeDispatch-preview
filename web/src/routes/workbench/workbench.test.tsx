import { createMemoryHistory } from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from '../../App'
import { createAppRouter } from '../../router'

function renderWorkbench() {
  const history = createMemoryHistory({
    initialEntries: ['/workbench'],
  })
  const testRouter = createAppRouter(history, { authCheck: async () => true })
  return render(<App router={testRouter} />)
}

afterEach(() => {
  vi.restoreAllMocks()
})

test('loads configured models and context items, lets user select options and send a message', async () => {
  const user = userEvent.setup()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url.endsWith('/api/v1/llm/config')) {
      return Response.json({
        code: 0,
        message: 'ok',
        data: {
          configured: true,
          source: 'user',
          base_url: 'https://llm.example/v1',
          has_api_key: true,
          available_models: ['gpt-5', 'claude-4-sonnet'],
          default_model: 'gpt-5',
          split_model: 'gpt-5',
          coding_model: 'claude-4-sonnet',
          review_model: 'gpt-5',
        },
      })
    }
    if (url.endsWith('/api/v1/repos')) {
      return Response.json({
        code: 0,
        message: 'ok',
        data: {
          items: [
            {
              id: 'repo-1',
              name: 'Portal Web',
              project_path: 'group/portal-web',
            },
          ],
        },
      })
    }
    if (url.endsWith('/api/v1/issues')) {
      return Response.json({
        code: 0,
        message: 'ok',
        data: {
          items: [
            {
              id: 'issue-1',
              issue_iid: 42,
              title: '支持工作台首屏',
              project_path: 'group/issues',
            },
          ],
        },
      })
    }
    throw new Error(`Unexpected request: ${url}`)
  })

  renderWorkbench()

  const textarea =
    await screen.findByPlaceholderText('聊聊你的想法，或交给我一件事')
  expect(textarea).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '发送消息' })).toBeDisabled()

  // Wait for default model from /api/v1/llm/config
  const modelButton = screen.getByRole('button', { name: '选择模型' })
  await screen.findByText('gpt-5')

  // Switch model to claude-4-sonnet
  await user.click(modelButton)
  const modelMenu = screen.getByRole('menu', { name: '模型列表' })
  await user.click(
    within(modelMenu).getByRole('menuitemradio', { name: 'claude-4-sonnet' }),
  )
  expect(modelButton).toHaveTextContent('claude-4-sonnet')

  // Attach repo and issue via + picker, then remove issue
  await user.click(screen.getByRole('button', { name: '添加上下文' }))
  const contextMenu = screen.getByRole('menu', { name: '关联仓库与 Issue' })
  await user.click(
    within(contextMenu).getByRole('menuitemcheckbox', { name: 'Portal Web' }),
  )
  await user.click(
    within(contextMenu).getByRole('menuitemcheckbox', {
      name: '#42 支持工作台首屏',
    }),
  )
  const attachedBar = screen.getByLabelText('已关联上下文')
  expect(within(attachedBar).getByText('Portal Web')).toBeInTheDocument()
  expect(
    within(attachedBar).getByText('#42 支持工作台首屏'),
  ).toBeInTheDocument()

  await user.click(
    screen.getByRole('button', { name: '移除上下文 #42 支持工作台首屏' }),
  )
  expect(
    within(attachedBar).queryByText('#42 支持工作台首屏'),
  ).not.toBeInTheDocument()

  // Switch mode and approval policy
  await user.click(screen.getByRole('button', { name: '选择工作模式' }))
  await user.click(
    within(screen.getByRole('menu', { name: '工作模式列表' })).getByRole(
      'menuitemradio',
      { name: /需求拆解/ },
    ),
  )
  expect(
    screen.getByRole('button', { name: '选择工作模式' }),
  ).toHaveTextContent('需求拆解')

  await user.click(screen.getByRole('button', { name: '选择审批策略' }))
  await user.click(
    within(screen.getByRole('menu', { name: '审批策略列表' })).getByRole(
      'menuitemradio',
      { name: /仅规划/ },
    ),
  )
  expect(
    screen.getByRole('button', { name: '选择审批策略' }),
  ).toHaveTextContent('仅规划')

  // Submit via Enter key
  await user.type(textarea, '帮我拆分这个前端需求{Enter}')

  expect(await screen.findByText('帮我拆分这个前端需求')).toBeInTheDocument()
  expect(screen.getByText(/使用模型：claude-4-sonnet/)).toBeInTheDocument()
  expect(screen.getByText(/工作模式：需求拆解/)).toBeInTheDocument()
  expect(screen.getByText(/审批策略：仅规划/)).toBeInTheDocument()
  expect(screen.getByText(/关联上下文：Portal Web/)).toBeInTheDocument()

  // Reset conversation back to welcome screen
  await user.click(screen.getByRole('button', { name: '新建对话' }))
  expect(screen.getByLabelText('快捷任务建议')).toBeInTheDocument()
})

test('fills composer from quick prompt chip and degrades gracefully when gateway is unconfigured', async () => {
  const user = userEvent.setup()
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(null, { status: 500 }),
  )

  renderWorkbench()

  const textarea =
    await screen.findByPlaceholderText('聊聊你的想法，或交给我一件事')
  await user.click(screen.getByRole('button', { name: '拆解跨仓库需求' }))
  expect(textarea).toHaveValue(
    '帮我分析当前母 Issue 的前后端影响范围，并按依赖关系拆分执行波次。',
  )
  expect(
    screen.getByRole('button', { name: '选择工作模式' }),
  ).toHaveTextContent('需求拆解')

  // Model menu shows fallback guidance to /models
  const modelButton = screen.getByRole('button', { name: '选择模型' })
  expect(modelButton).toHaveTextContent('模型')
  await user.click(modelButton)
  expect(
    screen.getByRole('link', { name: '前往模型网关配置' }),
  ).toBeInTheDocument()
})
