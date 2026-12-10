import { afterEach, expect, test, vi } from 'vitest'
import { hasActiveSession } from './auth'

afterEach(() => {
  vi.restoreAllMocks()
})

test('checks the current session with cookies and reports its status', async () => {
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(
      Response.json({
        code: 0,
        message: 'ok',
        data: { id: 'user-1', username: 'alice' },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ code: 401, message: '请先登录' }, { status: 401 }),
    )

  await expect(hasActiveSession()).resolves.toBe(true)
  await expect(hasActiveSession()).resolves.toBe(false)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/auth/me', {
    credentials: 'include',
  })
})

test('treats a failed session request as unauthenticated', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'))

  await expect(hasActiveSession()).resolves.toBe(false)
})
