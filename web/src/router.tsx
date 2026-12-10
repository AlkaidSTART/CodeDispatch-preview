import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router'
import type { RouterHistory } from '@tanstack/react-router'
import { AppShell } from './components/layout/AppShell'
import { InboxPage } from './pages/InboxPage'
import { IssueDetailPage } from './pages/IssueDetailPage'
import { IssuesPage } from './pages/IssuesPage'
import { LoginPage } from './pages/LoginPage'
import { ReposPage } from './pages/ReposPage'
import { RunsPage } from './pages/RunsPage'
import { SettingsPage } from './pages/SettingsPage'

const rootRoute = createRootRoute({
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

export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    history,
    defaultPreload: 'intent',
  })
}

export const router = createAppRouter()

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
