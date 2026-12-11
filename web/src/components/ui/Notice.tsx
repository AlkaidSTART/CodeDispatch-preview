import type { ReactNode } from 'react'

type NoticeTone = 'error' | 'success' | 'warning' | 'info'

interface NoticeProps {
  tone: NoticeTone
  children: ReactNode
}

const toneClasses: Record<NoticeTone, string> = {
  error: 'border-red-200 bg-red-50 text-red-700',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-700',
  info: 'border-neutral-200 bg-neutral-50 text-neutral-700',
}

export function Notice({ tone, children }: NoticeProps) {
  return (
    <p
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
      className={`break-words rounded-xl border px-4 py-3 text-[13px] ${toneClasses[tone]}`}
    >
      {children}
    </p>
  )
}
