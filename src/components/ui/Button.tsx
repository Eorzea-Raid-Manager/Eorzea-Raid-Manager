import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
type Size = 'md' | 'sm'

const base =
  'inline-flex items-center justify-center gap-2 rounded-md font-medium text-sm transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50'
const variants: Record<Variant, string> = {
  primary: 'bg-gold text-bg hover:bg-ink',
  secondary: 'border border-elevated text-ink hover:bg-elevated',
  danger: 'border border-danger text-danger hover:bg-danger/10',
  ghost: 'text-muted hover:text-ink',
}
const sizes: Record<Size, string> = {
  md: 'min-h-11 px-4',
  sm: 'min-h-9 px-3',
}

/** <Link>처럼 버튼 모양이 필요한 요소에 같은 스타일을 적용할 때 사용합니다. */
export function buttonClass(variant: Variant = 'primary', size: Size = 'md', className?: string) {
  return cn(base, variants[variant], sizes[size], className)
}

type ButtonProps = ComponentProps<'button'> & { variant?: Variant; size?: Size; loading?: boolean }

export function Button({ variant = 'primary', size = 'md', loading = false, className, disabled, children, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
      {...props}
    >
      {loading ? '처리 중…' : children}
    </button>
  )
}
