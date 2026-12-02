import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Tone = 'gold' | 'ok' | 'warn' | 'danger' | 'muted'
const tones: Record<Tone, string> = {
  gold: 'border-gold text-gold',
  ok: 'border-ok text-ok',
  warn: 'border-warn text-warn',
  danger: 'border-danger text-danger',
  muted: 'border-elevated text-muted',
}

export function Badge({ tone = 'muted', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn('inline-block whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs', tones[tone])}>{children}</span>
}
