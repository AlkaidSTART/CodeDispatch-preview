import { createMemoryHistory } from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { App } from '../App'
import { createAppRouter } from '../router'

export function renderAtPath(initialPath: string) {
  const history = createMemoryHistory({ initialEntries: [initialPath] })
  return render(
    <App router={createAppRouter(history, { authCheck: async () => true })} />,
  )
}
