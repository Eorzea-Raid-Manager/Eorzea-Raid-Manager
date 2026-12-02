import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { toUserMessage } from '@/lib/errors'

export function LoadingBlock({ label = '불러오는 중…' }: { label?: string }) {
  return (
    <div role="status" className="py-12 text-center text-sm text-muted">
      {label}
    </div>
  )
}

/** 데이터가 없을 때: 무엇이 비었는지와 다음 행동을 안내합니다. */
export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-elevated px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {description && <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border border-danger px-4 py-3 text-sm">
      <span>{toUserMessage(error)}</span>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>다시 시도</Button>}
    </div>
  )
}
