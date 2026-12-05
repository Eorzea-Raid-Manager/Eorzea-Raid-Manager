import { Link } from 'react-router'
import { useAnnouncements } from '@/features/raid/api'
import { formatSeoul } from '@/lib/time'

/** 다음 레이드 공대에서 고정한 공지를 한 줄로 보여 줍니다. 고정한 공지가 없으면 아무것도 그리지 않습니다. */
export function PartyNotice({ partyId }: { partyId: string }) {
  const q = useAnnouncements(partyId)
  const n = q.data?.find((a) => a.is_pinned)
  if (!n) return null
  return (
    <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border border-elevated bg-elevated px-4 py-2.5">
      <span className="shrink-0 rounded-sm border border-gold px-2 py-px text-[11px] font-bold text-gold">공지</span>
      <p className="min-w-0 flex-1 basis-56 text-sm leading-relaxed">
        <span className="font-medium">{n.title}</span>
        <span className="ml-2.5 font-mono text-xs text-muted">{formatSeoul(n.created_at, 'MM.dd')}</span>
      </p>
      <Link to={`/parties/${partyId}/announcements`} className="shrink-0 py-1.5 text-[13px] text-gold hover:text-ink">자세히 →</Link>
    </div>
  )
}
