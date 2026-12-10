import type { ReactNode } from 'react'
import { motion } from 'motion/react'

interface PageContainerProps {
  title: string
  description: string
  badge?: string
  actions?: ReactNode
  children: ReactNode
}

export function PageContainer({
  title,
  description,
  badge,
  actions,
  children,
}: PageContainerProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-5xl px-6 py-8 sm:px-10 sm:py-11"
    >
      <header className="mb-10 flex flex-col gap-4 border-b border-neutral-100 pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-[22px] font-semibold tracking-tight text-neutral-950">
              {title}
            </h1>
            {badge ? (
              <span className="inline-flex items-center rounded-full border border-neutral-200/90 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-medium text-neutral-600">
                {badge}
              </span>
            ) : null}
          </div>
          <p className="max-w-2xl text-[13.5px] leading-relaxed text-neutral-500">
            {description}
          </p>
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-2.5">{actions}</div>
        ) : null}
      </header>

      <div className="space-y-6">{children}</div>
    </motion.div>
  )
}
