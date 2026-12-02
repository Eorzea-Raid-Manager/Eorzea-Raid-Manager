import { useState } from 'react'
import { cn } from '@/lib/utils'
import type { Job } from '@/types/db'

const ROLE_COLOR: Record<string, string> = { TANK: 'border-sky-700/60', HEALER: 'border-emerald-700/60', DPS: 'border-red-800/60' }

/** 직업 아이콘. 이미지를 못 불러오면 직업 약어로 대신 보여 줍니다. */
export function JobIcon({ job, code, size = 20, className }: { job?: Job | null; code?: string | null; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false)
  const abbr = job?.code ?? code
  if (!abbr) return null
  const style = { width: size, height: size }
  if (!job?.icon_url || failed) {
    return (
      <span aria-hidden style={{ ...style, fontSize: Math.max(8, size * 0.38) }}
        className={cn('inline-flex shrink-0 items-center justify-center border bg-elevated font-bold leading-none text-muted', job ? ROLE_COLOR[job.role] : 'border-elevated', className)}>
        {abbr}
      </span>
    )
  }
  return <img src={job.icon_url} alt="" aria-hidden style={style} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={cn('shrink-0', className)} />
}
