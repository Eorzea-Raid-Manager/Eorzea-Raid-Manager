import { cn } from '@/lib/utils'
import type { Job, JobRole } from '@/types/db'

/**
 * 직업 아이콘. 게임 이미지를 쓰지 않고, 역할(탱커·힐러·근거리·원거리 물리·원거리 마법)마다
 * 직접 그린 단순한 마크를 역할 색으로 보여 줍니다. 같은 역할 안의 직업은 모양이 같으므로
 * 직업 이름은 항상 옆에 함께 적어 주세요.
 */
const SHAPE: Record<JobRole, { color: string; path: string }> = {
  TANK: { color: 'text-sky-400', path: 'M12 3 L19 6 V12 C19 16.5 15.8 19.8 12 21 C8.2 19.8 5 16.5 5 12 V6 Z' },
  HEALER: { color: 'text-emerald-400', path: 'M12 4.5 V19.5 M4.5 12 H19.5' },
  MELEE: { color: 'text-red-400', path: 'M19 5 L9 15 M6.5 13 L11 17.5 M7 17 L4.5 19.5' },
  PHYSICAL_RANGED: { color: 'text-amber-400', path: 'M8 4 Q19 12 8 20 M8 4 V20 M3.5 12 H16' },
  MAGICAL_RANGED: { color: 'text-violet-400', path: 'M12 3 L14 10 L21 12 L14 14 L12 21 L10 14 L3 12 L10 10 Z' },
}

/** 직업 정보를 아직 못 불러왔을 때 약어로 역할을 알아내기 위한 표 */
const ROLE_BY_CODE: Record<string, JobRole> = {
  PLD: 'TANK', WAR: 'TANK', DRK: 'TANK', GNB: 'TANK',
  WHM: 'HEALER', SCH: 'HEALER', AST: 'HEALER', SGE: 'HEALER',
  MNK: 'MELEE', DRG: 'MELEE', NIN: 'MELEE', SAM: 'MELEE', RPR: 'MELEE', VPR: 'MELEE',
  BRD: 'PHYSICAL_RANGED', MCH: 'PHYSICAL_RANGED', DNC: 'PHYSICAL_RANGED',
  BLM: 'MAGICAL_RANGED', SMN: 'MAGICAL_RANGED', RDM: 'MAGICAL_RANGED', PCT: 'MAGICAL_RANGED',
}

export function roleOf(job?: Pick<Job, 'role'> | null, code?: string | null): JobRole | null {
  return job?.role ?? (code ? ROLE_BY_CODE[code] ?? null : null)
}

export function JobIcon({ job, code, size = 20, className }: { job?: Job | null; code?: string | null; size?: number; className?: string }) {
  const role = roleOf(job, job?.code ?? code)
  if (!role) return null
  const shape = SHAPE[role]
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6}
      strokeLinecap="round" strokeLinejoin="round" className={cn('shrink-0', shape.color, className)}>
      <path d={shape.path} />
    </svg>
  )
}
