import { useParams } from 'react-router'
import { LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { JobIcon } from '@/components/common/JobIcon'
import { PARTY_TYPE_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { useSharedRoster } from './api'

const KIND: Record<string, string> = { TANK: '탱커', HEALER: '힐러', DPS: '딜러' }

/** 로그인 없이 보는 로스터 (읽기 전용) */
export function SharedRosterPage() {
  const { token = '' } = useParams()
  const roster = useSharedRoster(token)

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-5 py-10">
      {roster.isLoading ? <LoadingBlock /> : roster.error || !roster.data ? (
        <div className="flex flex-col gap-2 py-16 text-center">
          <h1 className="font-display text-xl text-gold">열 수 없는 링크예요</h1>
          <p className="text-sm text-muted">기간이 지났거나 공대장이 링크를 닫았을 수 있어요.</p>
        </div>
      ) : (
        <>
          <header className="flex flex-col gap-1">
            <p className="text-xs text-muted">{roster.data.party_name} · {PARTY_TYPE_LABEL[roster.data.content_type]}</p>
            <h1 className="font-display text-2xl text-gold">{roster.data.title}</h1>
            <p className="text-sm text-muted">{formatSeoul(roster.data.start_at, 'M월 d일 HH:mm')} ~ {formatSeoul(roster.data.end_at, 'HH:mm')}
              {roster.data.cancelled && <span className="ml-2"><Badge tone="warn">취소됨</Badge></span>}</p>
          </header>
          <ul className="flex flex-col">
            {roster.data.assignments.map((a) => {
              const job = a.job && a.job_role ? { code: a.job, name_ko: a.job_name ?? a.job, role: a.job_role, icon_url: a.icon_url, sort_order: 0, is_active: true } : null
              return (
                <li key={a.position} className="flex items-center gap-3 border-t border-elevated py-3 first:border-t-0">
                  <div className="w-20 shrink-0"><p className="font-display text-gold">{a.position}</p><p className="text-xs text-muted">{KIND[a.kind]}</p></div>
                  <span className={a.name ? 'font-medium' : 'text-muted'}>{a.name ?? '비어 있음'}</span>
                  {a.job && <span className="flex items-center gap-1.5 text-sm text-muted"><JobIcon job={job} code={a.job} />{a.job_name ?? a.job}</span>}
                  {a.is_substitute && <Badge tone="warn">대타</Badge>}
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-muted">{formatSeoul(roster.data.expires_at, 'M/d HH:mm')}까지 볼 수 있는 읽기 전용 링크예요.</p>
        </>
      )}
    </main>
  )
}
