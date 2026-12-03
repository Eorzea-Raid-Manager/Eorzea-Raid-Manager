export const MAX_FILES = 3
export const MAX_BYTES = 5 * 1024 * 1024
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export const extOf = (mime: string) => TYPES[mime]

/** 새로 고른 파일을 현재 목록에 더해도 되는지 검사합니다. 안 되는 파일은 빼고, 이유를 돌려줍니다. */
export function addFiles(current: File[], picked: File[]): { files: File[]; error: string | null } {
  const files = [...current]
  let error: string | null = null
  for (const f of picked) {
    if (!TYPES[f.type]) error = 'PNG, JPG, WEBP 이미지만 첨부할 수 있어요.'
    else if (f.size > MAX_BYTES) error = `${f.name}: 한 장당 5MB까지예요.`
    else if (files.length >= MAX_FILES) error = `첨부 파일은 ${MAX_FILES}개까지예요.`
    else files.push(f)
  }
  return { files, error }
}

export function formatBytes(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`
}

/** 문의와 함께 보낼 접속 환경 정보. 화면 주소는 경로만(검색어·해시 제외), 브라우저는 종류 문자열만 보냅니다. */
export function currentContext() {
  return { url: window.location.pathname.slice(0, 200), agent: navigator.userAgent.slice(0, 200) }
}
