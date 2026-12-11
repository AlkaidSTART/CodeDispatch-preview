import { XIcon } from '@phosphor-icons/react'
import { useEffect, useId } from 'react'
import type { ReactNode } from 'react'

interface DrawerProps {
  open: boolean
  title: string
  subtitle?: ReactNode
  headerActions?: ReactNode
  footer?: ReactNode
  onClose: () => void
  children: ReactNode
}

export function Drawer({
  open,
  title,
  subtitle,
  headerActions,
  footer,
  onClose,
  children,
}: DrawerProps) {
  const titleId = useId()

  useEffect(() => {
    if (!open) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-neutral-950/25"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-full w-full max-w-2xl flex-col border-l border-neutral-200 bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-neutral-200/80 px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="break-words text-[16px] font-semibold leading-snug text-neutral-950"
            >
              {title}
            </h2>
            {subtitle ? <div className="mt-1.5">{subtitle}</div> : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
            <button
              type="button"
              aria-label="关闭"
              onClick={onClose}
              className="rounded-md p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
            >
              <XIcon size={17} />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {children}
        </div>
        {footer ? (
          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-neutral-200/80 bg-[#FAFAFA] px-6 py-3.5">
            {footer}
          </footer>
        ) : null}
      </section>
    </div>
  )
}
