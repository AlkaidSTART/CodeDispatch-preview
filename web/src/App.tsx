import { RouterProvider } from '@tanstack/react-router'
import { MotionConfig } from 'motion/react'
import { router as defaultRouter } from './router'
import type { createAppRouter } from './router'

interface AppProps {
  router?: ReturnType<typeof createAppRouter>
}

export function App({ router = defaultRouter }: AppProps) {
  return (
    <MotionConfig reducedMotion="user">
      <RouterProvider router={router} />
    </MotionConfig>
  )
}

export default App
