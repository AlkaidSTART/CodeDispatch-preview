import type { ReactNode } from 'react'

interface EmptyStateProps {
  icon: ReactNode
  title: string
  description: ReactNode
  action?: ReactNode
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 bg-[#FAFAFA]/60 px-6 py-16 text-center">
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200/80 bg-white text-neutral-500">
        {icon}
      </span>
      <p className="text-[14px] font-medium text-neutral-900">{title}</p>
      <p className="mx-auto mt-1.5 max-w-lg text-[13px] text-neutral-500">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </section>
  )
}
