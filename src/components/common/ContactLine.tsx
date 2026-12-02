import { CONTACT_EMAIL, CONTACT_INGAME } from '@/lib/config'

/** 모든 화면 하단에서 같은 문의처를 보여 줍니다. */
export function ContactLine({ className }: { className?: string }) {
  return (
    <p className={className}>
      문의: <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">{CONTACT_EMAIL}</a> 또는 게임 안 {CONTACT_INGAME}
    </p>
  )
}
