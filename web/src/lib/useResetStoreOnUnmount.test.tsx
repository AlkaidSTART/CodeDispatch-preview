import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { create } from 'zustand'
import { useResetStoreOnUnmount } from './useResetStoreOnUnmount'

interface TestState {
  value: number
  setValue: (value: number) => void
  reset: () => void
}

const useTestStore = create<TestState>((set) => ({
  value: 0,
  setValue: (value) => set({ value }),
  reset: () => set({ value: 0 }),
}))

beforeEach(() => {
  useTestStore.getState().reset()
})

test('resets a route store and becomes inactive when its owner unmounts', () => {
  const { result, unmount } = renderHook(() =>
    useResetStoreOnUnmount(useTestStore((state) => state.reset)),
  )

  act(() => {
    useTestStore.getState().setValue(7)
  })
  expect(useTestStore.getState().value).toBe(7)
  expect(result.current.current).toBe(true)

  unmount()
  expect(useTestStore.getState().value).toBe(0)
  expect(result.current.current).toBe(false)
})
