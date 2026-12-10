import { Outlet } from '@tanstack/react-router'
import { ListIcon } from '@phosphor-icons/react'
import { useUiStore } from '../../stores/uiStore'
import { Sidebar } from './Sidebar'

export function AppShell() {
  const setMobileSidebarOpen = useUiStore((state) => state.setMobileSidebarOpen)

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white text-neutral-900">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
        {/* Mobile top bar */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-neutral-200/80 bg-[#FAFAFA] px-4 md:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="打开导航菜单"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-200/60 hover:text-neutral-950"
          >
            <ListIcon size={18} weight="regular" />
          </button>
          <span className="flex items-center gap-2 text-[13.5px] font-semibold tracking-tight text-neutral-950">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-neutral-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <img
                src="/logo.webp"
                alt="CodeDispatch"
                className="h-5 w-5 object-contain"
              />
            </span>
            CodeDispatch
          </span>
          <span className="w-8" />
        </div>

        <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-white">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
