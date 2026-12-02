import { useId, type ComponentProps, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const inputClass =
  'w-full min-h-11 rounded-md border border-elevated bg-surface px-3 text-sm text-ink disabled:opacity-60 aria-[invalid=true]:border-danger focus:border-gold'

type FieldShellProps = { label: string; hint?: string; error?: string; id: string; children: ReactNode }

function FieldShell({ label, hint, error, id, children }: FieldShellProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  )
}

function describedBy(id: string, hint?: string, error?: string) {
  return error ? `${id}-error` : hint ? `${id}-hint` : undefined
}

type Common = { label: string; hint?: string; error?: string }

export function TextInput({ label, hint, error, className, ...props }: ComponentProps<'input'> & Common) {
  const id = useId()
  return (
    <FieldShell label={label} hint={hint} error={error} id={id}>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)}
        className={cn(inputClass, className)} {...props} />
    </FieldShell>
  )
}

export function TextArea({ label, hint, error, className, ...props }: ComponentProps<'textarea'> & Common) {
  const id = useId()
  return (
    <FieldShell label={label} hint={hint} error={error} id={id}>
      <textarea id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)}
        className={cn(inputClass, 'min-h-24 py-2 leading-relaxed', className)} {...props} />
    </FieldShell>
  )
}

export function SelectInput({ label, hint, error, className, children, ...props }: ComponentProps<'select'> & Common) {
  const id = useId()
  return (
    <FieldShell label={label} hint={hint} error={error} id={id}>
      <select id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)}
        className={cn(inputClass, className)} {...props}>
        {children}
      </select>
    </FieldShell>
  )
}

export function Checkbox({ label, className, ...props }: ComponentProps<'input'> & { label: ReactNode }) {
  return (
    <label className={cn('flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink', className)}>
      <input type="checkbox" className="size-4 accent-gold" {...props} />
      <span>{label}</span>
    </label>
  )
}
