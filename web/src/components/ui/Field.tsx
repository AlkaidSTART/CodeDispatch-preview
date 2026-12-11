import type { ReactNode } from 'react'

interface FieldProps {
  label: string
  children: ReactNode
  className?: string
  labelClassName?: string
}

export function Field({
  label,
  children,
  className = '',
  labelClassName = '',
}: FieldProps) {
  return (
    <label
      className={`block space-y-1.5 text-[12.5px] font-medium text-neutral-700 ${className}`}
    >
      <span className={labelClassName}>{label}</span>
      {children}
    </label>
  )
}
