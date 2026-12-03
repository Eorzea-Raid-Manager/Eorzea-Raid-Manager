/**
 * 오류 수집(Sentry). VITE_SENTRY_DSN이 있을 때만 켜지고, 없으면 아무 일도 하지 않습니다.
 * 개인정보를 보내지 않도록 IP·쿠키·사용자 정보는 수집하지 않고, 성능 추적도 끕니다.
 */
type SentryModule = typeof import('@sentry/browser')
let sentry: Promise<SentryModule> | null = null

export function initMonitoring() {
  const dsn = import.meta.env.VITE_SENTRY_DSN
  if (!dsn || sentry) return
  sentry = import('@sentry/browser').then((s) => {
    s.init({
      dsn,
      environment: import.meta.env.MODE,
      tracesSampleRate: 0,
      // 이메일 주소가 오류 메시지에 섞여 들어가는 경우를 가립니다.
      beforeSend(event) {
        const scrub = (v?: string) => v?.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
        event.message = scrub(event.message)
        event.exception?.values?.forEach((x) => { x.value = scrub(x.value) })
        return event
      },
    })
    return s
  })
}

/** 화면이 깨진 오류처럼 직접 잡은 오류를 보냅니다. 수집이 꺼져 있으면 콘솔에만 남깁니다. */
export function reportError(error: unknown, context?: string) {
  console.error(context ?? '오류', error)
  void sentry?.then((s) => s.captureException(error, context ? { tags: { context } } : undefined))
}
