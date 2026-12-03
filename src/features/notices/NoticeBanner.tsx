import { useState } from 'react'
import { Link } from 'react-router'
import { NOTICE_CATEGORY_LABEL } from '@/lib/labels'
import { useBannerNotice } from './api'

const key = (id: string) => `notice-dismissed:${id}`
const wasDismissed = (id: string) => { try { return localStorage.getItem(key(id)) === '1' } catch { return false } }

/** 고정된 최신 공지를 앱 위쪽에 한 줄로 보여 줍니다. 닫으면 그 공지는 다시 나오지 않아요. */
export function NoticeBanner() {
  const q = useBannerNotice()
  const [closed, setClosed] = useState<string | null>(null)
  const n = q.data
  if (!n || closed === n.id || wasDismissed(n.id)) return null

  const close = () => {
    try { localStorage.setItem(key(n.id), '1') } catch { /* 저장이 막혀도 이번 화면에서는 닫습니다 */ }
    setClosed(n.id)
  }
  return (
    <div role="status" className="flex items-center gap-3 border-b border-gold/40 bg-elevated px-5 py-2.5 text-sm">
      <span className="shrink-0 text-xs text-gold">{NOTICE_CATEGORY_LABEL[n.category]}</span>
      <Link to={`/notices/${n.id}`} className="min-w-0 flex-1 truncate text-ink">{n.title}</Link>
      <button type="button" onClick={close} aria-label="공지 닫기" className="min-h-9 shrink-0 cursor-pointer px-2 text-muted hover:text-ink">닫기</button>
    </div>
  )
}
