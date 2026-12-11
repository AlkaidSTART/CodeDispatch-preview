import { useEffect, useRef } from 'react'

export function useResetStoreOnUnmount(reset: () => void) {
  const activeRef = useRef(true)

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
      reset()
    }
  }, [reset])

  return activeRef
}
