import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router'
import type { RouterHistory } from '@tanstack/react-router'
import { AppShell } from './components/layout/AppShell'
import { hasActiveSession } from './lib/auth'
import { InboxPage } from './pages/InboxPage'
import { IssueDetailPage } from './pages/IssueDetailPage'
import { IssuesPage } from './pages/IssuesPage'
import { LoginPage } from './pages/LoginPage'
import { ReposPage } from './pages/ReposPage'
import { RunsPage } from './pages/RunsPage'
import { SettingsPage } from './pages/SettingsPage'

interface RouterContext {
  authCheck: () => Promise<boolean>
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => <Outlet />,
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/inbox' })
  },
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
})

const appLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_app',
  beforeLoad: async ({ context }) => {
    if (!(await context.authCheck())) {
      throw redirect({
        to: '/login',
        search: { auth: 'required' },
      })
    }
  },
  component: AppShell,
})

const inboxRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/inbox',
  component: InboxPage,
})

const issuesRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/issues',
  component: IssuesPage,
})

const issueDetailRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/issues/$issueId',
  component: IssueDetailPage,
})

const runsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/runs',
  component: RunsPage,
})

const reposRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/repos',
  component: ReposPage,
})

const settingsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/settings',
  component: SettingsPage,
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  appLayoutRoute.addChildren([
    inboxRoute,
    issuesRoute,
    issueDetailRoute,
    runsRoute,
    reposRoute,
    settingsRoute,
  ]),
])

export function createAppRouter(
  history?: RouterHistory,
  options: { authCheck?: RouterContext['authCheck'] } = {},
) {
  return createRouter({
    routeTree,
    history,
    defaultPreload: 'intent',
    context: {
      authCheck: options.authCheck ?? hasActiveSession,
    },
  })
}

export const router = createAppRouter()

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
