import { useId, useState } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { SidebarSimpleIcon, SignOutIcon, XIcon } from '@phosphor-icons/react'
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from 'motion/react'
import { SIDEBAR_SECTIONS } from '../../config/navigation'
import { useUiStore } from '../../stores/uiStore'

function isNavItemActive(pathname: string, target: string): boolean {
  if (pathname === target) {
    return true
  }
  return pathname.startsWith(`${target}/`)
}

const ACTIVE_PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
}

const HOVER_PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 36,
  mass: 0.6,
}

const ICON_BUTTON_SPRING = {
  type: 'spring' as const,
  stiffness: 480,
  damping: 30,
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
  const layoutGroupId = useId()
  const prefersReducedMotion = useReducedMotion()
  const [hoveredPath, setHoveredPath] = useState<string | null>(null)

  const activePillTransition = prefersReducedMotion
    ? { duration: 0.01 }
    : ACTIVE_PILL_SPRING
  const hoverPillTransition = prefersReducedMotion
    ? { duration: 0.01 }
    : HOVER_PILL_SPRING

  return (
    <LayoutGroup id={layoutGroupId}>
      <div className="flex h-full flex-col bg-[#FAFAFA] text-neutral-700 select-none">
        {/* Brand & collapse control */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-neutral-200/70 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <Link
            to="/workbench"
            onClick={onNavigate}
            className="group flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1 text-neutral-950 transition-all duration-150 ease-out hover:bg-neutral-200/60 hover:ring-1 hover:ring-neutral-300/50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/70"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all duration-150 ease-out group-hover:scale-105 group-hover:border-neutral-300 group-hover:shadow-[0_2px_6px_rgba(0,0,0,0.08)]">
              <img
                src="/logo.webp"
                alt="CodeDispatch"
                className="h-6 w-6 object-contain transition-transform duration-150 ease-out group-hover:scale-105"
              />
            </span>
            {!collapsed ? (
              <div className="flex min-w-0 flex-col leading-none transition-transform duration-150 ease-out group-hover:translate-x-0.5">
                <span className="truncate whitespace-nowrap text-[13.5px] font-semibold tracking-tight text-neutral-950">
                  CodeDispatch
                </span>
                <span className="mt-1 truncate whitespace-nowrap text-[10.5px] font-normal text-neutral-400 transition-colors duration-150 group-hover:text-neutral-500">
                  AI 研发编排工作台
                </span>
              </div>
            ) : null}
          </Link>

          {onCloseMobile ? (
            <motion.button
              type="button"
              onClick={onCloseMobile}
              aria-label="关闭侧边栏"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.07 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              transition={ICON_BUTTON_SPRING}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors duration-150 hover:bg-neutral-200/75 hover:text-neutral-900 hover:ring-1 hover:ring-neutral-300/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/70"
            >
              <XIcon size={16} weight="regular" />
            </motion.button>
          ) : !collapsed ? (
            <motion.button
              type="button"
              onClick={toggleSidebar}
              aria-label="收起侧边栏"
              aria-expanded={!collapsed}
              whileHover={prefersReducedMotion ? undefined : { scale: 1.07 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              transition={ICON_BUTTON_SPRING}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors duration-150 hover:bg-neutral-200/75 hover:text-neutral-900 hover:ring-1 hover:ring-neutral-300/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/70"
            >
              <SidebarSimpleIcon size={16} weight="regular" />
            </motion.button>
          ) : null}
        </div>

        {/* Expand button when collapsed on desktop */}
        {collapsed && !onCloseMobile ? (
          <div className="flex justify-center pt-3">
            <motion.button
              type="button"
              onClick={toggleSidebar}
              aria-label="展开侧边栏"
              aria-expanded={!collapsed}
              whileHover={prefersReducedMotion ? undefined : { scale: 1.08 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              transition={ICON_BUTTON_SPRING}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 transition-colors duration-150 hover:bg-neutral-200/75 hover:text-neutral-900 hover:ring-1 hover:ring-neutral-300/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/70"
            >
              <SidebarSimpleIcon size={17} weight="regular" />
            </motion.button>
          </div>
        ) : null}

        {/* Navigation sections */}
        <nav
          aria-label="主导航"
          onMouseLeave={() => setHoveredPath(null)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) {
              setHoveredPath(null)
            }
          }}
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
                  const isHovered = hoveredPath === item.to
                  const IconComponent = item.icon

                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        onClick={onNavigate}
                        onMouseEnter={() => setHoveredPath(item.to)}
                        onFocus={() => setHoveredPath(item.to)}
                        title={collapsed ? item.label : undefined}
                        aria-current={active ? 'page' : undefined}
                        className={`group relative flex items-center rounded-lg text-[13.5px] transition-[color,transform] duration-150 ease-out active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/70 ${
                          collapsed
                            ? 'h-9 justify-center px-0'
                            : 'h-9 gap-2.5 px-2.5'
                        } ${
                          active
                            ? 'font-medium text-neutral-950'
                            : 'font-normal text-neutral-600 hover:text-neutral-950'
                        }`}
                      >
                        {isHovered && !active ? (
                          <motion.span
                            layoutId="sidebar-hover-indicator"
                            data-testid="sidebar-hover-indicator"
                            data-hovered-path={item.to}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{
                              layout: hoverPillTransition,
                              opacity: { duration: 0.12 },
                            }}
                            className="pointer-events-none absolute inset-0 rounded-lg bg-neutral-200/70 ring-1 ring-neutral-300/55"
                          />
                        ) : null}

                        {active ? (
                          <motion.span
                            layoutId="sidebar-active-indicator"
                            transition={activePillTransition}
                            className={`pointer-events-none absolute inset-0 rounded-lg bg-white ring-1 transition-shadow duration-150 ${
                              isHovered
                                ? 'shadow-[0_2px_6px_rgba(0,0,0,0.07)] ring-neutral-300/90'
                                : 'shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-neutral-200/85'
                            }`}
                          />
                        ) : null}

                        <span
                          className={`relative z-10 flex shrink-0 items-center justify-center transition-transform duration-150 ease-out ${
                            collapsed
                              ? 'group-hover:scale-110'
                              : 'group-hover:translate-x-0.5 group-hover:scale-105'
                          }`}
                        >
                          <IconComponent
                            size={17}
                            weight={active ? 'duotone' : 'regular'}
                            className={`transition-colors duration-150 ${
                              active
                                ? 'text-neutral-950'
                                : 'text-neutral-500 group-hover:text-neutral-900'
                            }`}
                          />
                        </span>

                        {!collapsed ? (
                          <span className="relative z-10 truncate transition-transform duration-150 ease-out group-hover:translate-x-0.5">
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
            to="/settings"
            onClick={onNavigate}
            title={collapsed ? '账号与平台连接' : undefined}
            className={`group flex items-center rounded-lg text-[12.5px] text-neutral-500 transition-all duration-150 ease-out hover:bg-neutral-200/65 hover:text-neutral-900 hover:ring-1 hover:ring-neutral-300/55 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/70 ${
              collapsed
                ? 'h-9 justify-center px-0'
                : 'justify-between px-2.5 py-2'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500/85 ring-4 ring-emerald-500/10 transition-all duration-150 ease-out group-hover:scale-110 group-hover:bg-emerald-500 group-hover:ring-emerald-500/20" />
              {!collapsed ? (
                <span className="truncate whitespace-nowrap font-medium text-neutral-700 transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-neutral-950">
                  账号与平台连接
                </span>
              ) : null}
            </span>
            {!collapsed ? (
              <SignOutIcon
                size={14}
                weight="regular"
                className="shrink-0 text-neutral-400 transition-all duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-neutral-700"
              />
            ) : null}
          </Link>
        </div>
      </div>
    </LayoutGroup>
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
