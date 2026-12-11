import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { Button } from './Button'
import { Dialog } from './Dialog'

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
