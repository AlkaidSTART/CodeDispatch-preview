import { XIcon } from '@phosphor-icons/react'
import { useId } from 'react'
import type { ReactNode } from 'react'

interface DialogProps {
  open: boolean
  title: string
  description: string
  onClose: () => void
  children: ReactNode
  maxWidth?: 'md' | '3xl'
}

const maxWidthClasses = {
  md: 'max-w-lg',
  '3xl': 'max-w-3xl',
}

export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  maxWidth = 'md',
}: DialogProps) {
  const titleId = useId()

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-neutral-950/25 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`max-h-[calc(100vh-2rem)] w-full ${maxWidthClasses[maxWidth]} overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[16px] font-semibold text-neutral-950"
            >
              {title}
            </h2>
            <p className="mt-1 text-[12.5px] text-neutral-500">{description}</p>
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="shrink-0 rounded-md p-1 text-neutral-400 hover:bg-neutral-100"
          >
            <XIcon size={17} />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
