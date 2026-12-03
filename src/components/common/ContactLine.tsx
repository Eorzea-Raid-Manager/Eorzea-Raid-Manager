import { CONTACT_EMAIL, CONTACT_INGAME } from '@/lib/config'

/** 모든 화면 하단에서 같은 문의처를 보여 줍니다. stacked는 좁은 사이드바용으로 줄을 나눠 보여 줍니다. */
export function ContactLine({ className, stacked }: { className?: string; stacked?: boolean }) {
  const mail = <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">{CONTACT_EMAIL}</a>
  if (stacked) {
    return (
      <p className={className}>
        <span className="grid grid-cols-[3rem_1fr] gap-x-2"><span>이메일</span><span className="min-w-0 break-all">{mail}</span></span>
        <span className="grid grid-cols-[3rem_1fr] gap-x-2"><span>인게임</span><span>{CONTACT_INGAME}</span></span>
      </p>
    )
  }
  return (
    <p className={className}>
      문의: {mail} 또는 인게임 {CONTACT_INGAME}
    </p>
  )
}
