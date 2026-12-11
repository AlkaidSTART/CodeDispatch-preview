import { useEffect } from 'react'

export function useResetStoreOnUnmount(reset: () => void) {
  useEffect(() => reset, [reset])
}
