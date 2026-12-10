import { Link, useRouterState } from '@tanstack/react-router'
import { SidebarSimpleIcon, SignOutIcon, XIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { SIDEBAR_SECTIONS } from '../../config/navigation'
import { useUiStore } from '../../stores/uiStore'

function isNavItemActive(pathname: string, target: string): boolean {
  if (pathname === target) {
    return true
  }
  return pathname.startsWith(`${target}/`)
}

interface SidebarContentProps {
  collapsed: boolean
  onNavigate?: () => void
  onCloseMobile?: () => void
}

function SidebarContent({
  collapsed,
  onNavigate,
  onCloseMobile,
}: SidebarContentProps) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const toggleSidebar = useUiStore((state) => state.toggleSidebar)

  return (
    <div className="flex h-full flex-col bg-[#FAFAFA] text-neutral-700 select-none">
      {/* Brand & collapse control */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-neutral-200/70 ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <Link
          to="/inbox"
          onClick={onNavigate}
          className="group flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1 text-neutral-950 transition-colors hover:bg-neutral-200/45"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <img
              src="/logo.webp"
              alt="CodeDispatch"
              className="h-6 w-6 object-contain"
            />
          </span>
          {!collapsed ? (
            <div className="flex min-w-0 flex-col leading-none">
              <span className="truncate whitespace-nowrap text-[13.5px] font-semibold tracking-tight text-neutral-950">
                CodeDispatch
              </span>
              <span className="mt-1 truncate whitespace-nowrap text-[10.5px] font-normal text-neutral-400">
                AI 研发编排工作台
              </span>
            </div>
          ) : null}
        </Link>

        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="关闭侧边栏"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-200/60 hover:text-neutral-800"
          >
            <XIcon size={16} weight="regular" />
          </button>
        ) : !collapsed ? (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="收起侧边栏"
            aria-expanded={!collapsed}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-200/60 hover:text-neutral-800"
          >
            <SidebarSimpleIcon size={16} weight="regular" />
          </button>
        ) : null}
      </div>

      {/* Expand button when collapsed on desktop */}
      {collapsed && !onCloseMobile ? (
        <div className="flex justify-center pt-3">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="展开侧边栏"
            aria-expanded={!collapsed}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-200/60 hover:text-neutral-800"
          >
            <SidebarSimpleIcon size={17} weight="regular" />
          </button>
        </div>
      ) : null}

      {/* Navigation sections */}
      <nav
        aria-label="主导航"
        className="flex-1 space-y-6 overflow-y-auto px-3 py-5"
      >
        {SIDEBAR_SECTIONS.map((section) => (
          <div key={section.id} className="space-y-1.5">
            {!collapsed ? (
              <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-neutral-400">
                {section.title}
              </div>
            ) : (
              <div className="mx-auto my-2 h-px w-5 bg-neutral-200/80" />
            )}

            <ul className="space-y-1">
              {section.items.map((item) => {
                const active = isNavItemActive(pathname, item.to)
                const IconComponent = item.icon

                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      onClick={onNavigate}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`relative flex items-center rounded-lg text-[13.5px] transition-colors ${
                        collapsed
                          ? 'h-9 justify-center px-0'
                          : 'h-9 gap-2.5 px-2.5'
                      } ${
                        active
                          ? 'font-medium text-neutral-950'
                          : 'font-normal text-neutral-600 hover:bg-neutral-200/45 hover:text-neutral-900'
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="sidebar-active-indicator"
                          transition={{
                            type: 'spring',
                            stiffness: 420,
                            damping: 34,
                          }}
                          className="absolute inset-0 rounded-lg bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-neutral-200/85"
                        />
                      ) : null}

                      <span className="relative z-10 flex shrink-0 items-center justify-center">
                        <IconComponent
                          size={17}
                          weight={active ? 'duotone' : 'regular'}
                          className={
                            active ? 'text-neutral-950' : 'text-neutral-500'
                          }
                        />
                      </span>

                      {!collapsed ? (
                        <span className="relative z-10 truncate">
                          {item.label}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer status & account entry */}
      <div className="shrink-0 border-t border-neutral-200/70 p-3">
        <Link
          to="/login"
          onClick={onNavigate}
          title={collapsed ? '账号与平台连接' : undefined}
          className={`flex items-center rounded-lg text-[12.5px] text-neutral-500 transition-colors hover:bg-neutral-200/50 hover:text-neutral-900 ${
            collapsed
              ? 'h-9 justify-center px-0'
              : 'justify-between px-2.5 py-2'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500/85 ring-4 ring-emerald-500/10" />
            {!collapsed ? (
              <span className="truncate whitespace-nowrap font-medium text-neutral-700">
                账号与平台连接
              </span>
            ) : null}
          </span>
          {!collapsed ? (
            <SignOutIcon
              size={14}
              weight="regular"
              className="shrink-0 text-neutral-400"
            />
          ) : null}
        </Link>
      </div>
    </div>
  )
}

export function Sidebar() {
  const sidebarCollapsed = useUiStore((state) => state.sidebarCollapsed)
  const mobileSidebarOpen = useUiStore((state) => state.mobileSidebarOpen)
  const setMobileSidebarOpen = useUiStore((state) => state.setMobileSidebarOpen)

  return (
    <>
      {/* Desktop sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: sidebarCollapsed ? 68 : 244 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className="hidden h-full shrink-0 overflow-hidden border-r border-neutral-200/80 md:block"
      >
        <SidebarContent collapsed={sidebarCollapsed} />
      </motion.aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileSidebarOpen ? (
          <div className="fixed inset-0 z-40 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileSidebarOpen(false)}
              className="absolute inset-0 bg-neutral-950/20 backdrop-blur-[1px]"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 h-full w-64 max-w-[85vw] border-r border-neutral-200/80 shadow-xl"
            >
              <SidebarContent
                collapsed={false}
                onNavigate={() => setMobileSidebarOpen(false)}
                onCloseMobile={() => setMobileSidebarOpen(false)}
              />
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  )
}
