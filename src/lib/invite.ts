/** 초대 링크 전체 주소나 토큰만 붙여넣어도 토큰(32자리 16진수)을 꺼냅니다. */
export function extractInviteToken(input: string): string | null {
  const match = input.trim().toLowerCase().match(/[0-9a-f]{32}/)
  return match ? match[0] : null
}

export function inviteUrl(token: string) {
  return `${window.location.origin}/invite/${token}`
}

const KEY = 'erm.postLoginPath'
/** 로그인이 필요해 이동한 경우, 로그인 후 돌아갈 경로를 기억합니다. */
export function rememberPostLoginPath(path: string) {
  try { sessionStorage.setItem(KEY, path) } catch { /* 저장소를 못 쓰는 환경은 무시 */ }
}
export function takePostLoginPath(): string | null {
  try {
    const value = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return value && value.startsWith('/') && !value.startsWith('//') ? value : null
  } catch { return null }
}
