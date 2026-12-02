import type { Job, PartyMember, PositionKind, RosterAssignment, RosterDraftItem, RosterPosition } from '@/types/db'

export const POSITION_CODES = ['MT', 'ST', 'H1', 'H2', 'D1', 'D2', 'D3', 'D4'] as const

const KIND_ROLES: Record<PositionKind, Job['role'][]> = {
  TANK: ['TANK'],
  HEALER: ['HEALER'],
  DPS: ['MELEE', 'PHYSICAL_RANGED', 'MAGICAL_RANGED'],
}

export const blankItem = (position_code: string): RosterDraftItem => ({
  position_code, member_user_id: null, job_code: null, is_substitute: false, substitute_name: null,
})

/** 서버에서 읽은 로스터를 8자리 편집용 배열로 */
export function toDraft(positions: Pick<RosterPosition, 'code'>[], rows: RosterAssignment[]): RosterDraftItem[] {
  const byPos = new Map(rows.map((r) => [r.position_code, r]))
  return positions.map((p) => {
    const r = byPos.get(p.code)
    return r
      ? { position_code: p.code, member_user_id: r.member_user_id, job_code: r.job_code, is_substitute: r.is_substitute, substitute_name: r.substitute_name }
      : blankItem(p.code)
  })
}

/** 저장 시 비어 있는 자리는 보내지 않습니다. */
export function toPayload(draft: RosterDraftItem[]): RosterDraftItem[] {
  return draft.filter((d) => d.member_user_id || d.substitute_name?.trim() || d.job_code).map((d) => ({
    ...d,
    substitute_name: d.substitute_name?.trim() || null,
    is_substitute: d.is_substitute || !!d.substitute_name?.trim(),
    member_user_id: d.substitute_name?.trim() ? null : d.member_user_id,
  }))
}

/** 이 자리에 맞는 직업 코드: 주직업이 맞으면 주직업, 아니면 부직업, 둘 다 아니면 비워 둡니다. */
export function jobFor(kind: PositionKind, member: Pick<PartyMember, 'main_job' | 'sub_job'>, jobs: Pick<Job, 'code' | 'role'>[]) {
  const role = new Map(jobs.map((j) => [j.code, j.role]))
  const fits = (c: string | null) => !!c && KIND_ROLES[kind].includes(role.get(c) as Job['role'])
  if (fits(member.main_job)) return member.main_job
  if (fits(member.sub_job)) return member.sub_job
  return null
}

/**
 * 공대원을 자리에 놓습니다. 이미 다른 자리에 있으면 두 자리를 맞바꿉니다. (드래그앤드롭·후보 선택 공통)
 * 순수 함수라서 화면 없이 테스트할 수 있습니다.
 */
export function placeMember(
  draft: RosterDraftItem[], userId: string, toPos: string,
  ctx: { kindOf: (pos: string) => PositionKind; members: PartyMember[]; jobs: Pick<Job, 'code' | 'role'>[]; substitute?: boolean },
): RosterDraftItem[] {
  const member = ctx.members.find((m) => m.user_id === userId)
  if (!member) return draft
  const target = draft.find((d) => d.position_code === toPos)
  const from = draft.find((d) => d.member_user_id === userId)
  if (!target || from?.position_code === toPos) return draft

  return draft.map((d) => {
    if (d.position_code === toPos) {
      return { ...d, member_user_id: userId, substitute_name: null, is_substitute: ctx.substitute ?? false,
        job_code: from?.job_code ?? jobFor(ctx.kindOf(toPos), member, ctx.jobs) ?? d.job_code }
    }
    if (from && d.position_code === from.position_code) {
      // 맞바꿈: 원래 자리에는 도착 자리에 있던 사람(또는 빈 자리)이 들어갑니다.
      return { ...d, member_user_id: target.member_user_id, substitute_name: target.substitute_name,
        is_substitute: target.is_substitute, job_code: target.job_code }
    }
    return d
  })
}

export function clearPosition(draft: RosterDraftItem[], pos: string) {
  return draft.map((d) => (d.position_code === pos ? blankItem(pos) : d))
}

export function sameDraft(a: RosterDraftItem[], b: RosterDraftItem[]) {
  return JSON.stringify(toPayload(a)) === JSON.stringify(toPayload(b))
}

/** 8자리 구성 검사: 탱커 2·힐러 2·딜러 4가 채워졌는지 */
export function rosterCompleteness(draft: RosterDraftItem[]) {
  const filled = draft.filter((d) => d.member_user_id || d.substitute_name?.trim()).length
  return { filled, total: draft.length }
}

/** 디스코드 등에 붙여 넣을 로스터 텍스트. 비어 있는 자리는 빼고, 대타는 (대타)로 표시합니다. */
export function rosterToText(
  head: { title: string; startLabel: string },
  items: RosterDraftItem[],
  nameOf: (userId: string) => string,
  jobNameOf: (code: string) => string | undefined,
): string {
  const lines = items
    .filter((i) => i.member_user_id || i.substitute_name?.trim())
    .map((i) => {
      const who = i.substitute_name?.trim() || (i.member_user_id ? nameOf(i.member_user_id) : '')
      const job = i.job_code ? jobNameOf(i.job_code) ?? i.job_code : null
      const extra = [job, i.is_substitute ? '대타' : null].filter(Boolean).join(', ')
      return `${i.position_code} ${who}${extra ? ` (${extra})` : ''}`
    })
  return [`[${head.title}] ${head.startLabel}`, ...(lines.length ? lines : ['(아직 배치된 사람이 없어요)'])].join('\n')
}
