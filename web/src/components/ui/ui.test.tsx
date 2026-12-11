import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { Drawer } from './Drawer'
import { MarkdownContent } from './MarkdownContent'

test('Button renders generic content and forwards native disabled state', () => {
  render(<Button disabled>保存</Button>)

  expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '保存' })).toHaveClass(
    'bg-neutral-950',
  )
})

test('Dialog exposes an accessible modal and invokes its close callback', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn<() => void>()
  const { rerender } = render(
    <Dialog open title="测试弹窗" description="通用弹窗" onClose={onClose}>
      内容
    </Dialog>,
  )

  expect(screen.getByRole('dialog', { name: '测试弹窗' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '关闭' }))
  expect(onClose).toHaveBeenCalledOnce()

  rerender(
    <Dialog
      open={false}
      title="测试弹窗"
      description="通用弹窗"
      onClose={onClose}
    >
      内容
    </Dialog>,
  )
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('Drawer closes on Escape and MarkdownContent renders structured blocks safely', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn<() => void>()
  render(
    <Drawer open title="详情抽屉" onClose={onClose}>
      <MarkdownContent
        content={
          '## 标题\n\n- [x] 已完成任务\n\n点击 [文档](https://example.com) 或 `inline()`\n\n```ts\nconst x = 1\n```'
        }
      />
    </Drawer>,
  )

  expect(screen.getByRole('dialog', { name: '详情抽屉' })).toBeInTheDocument()
  expect(screen.getByText('标题')).toBeInTheDocument()
  expect(screen.getByText('已完成任务')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '文档' })).toHaveAttribute(
    'href',
    'https://example.com',
  )
  expect(screen.getByText('inline()')).toBeInTheDocument()
  expect(screen.getByText('const x = 1')).toBeInTheDocument()

  await user.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalledOnce()
})
