export type TextPart = { text: string; href?: string }

/** 공지 본문에서 http(s) 주소만 링크로 바꿀 조각으로 나눕니다. 다른 서식은 지원하지 않습니다. */
export function splitLinks(body: string): TextPart[] {
  const parts: TextPart[] = []
  const re = /https?:\/\/[^\s<>"']+/g
  let last = 0
  for (const m of body.matchAll(re)) {
    const start = m.index ?? 0
    // 문장 끝의 문장부호는 주소에 넣지 않습니다.
    const url = m[0].replace(/[.,!?)\]}]+$/, '')
    if (start > last) parts.push({ text: body.slice(last, start) })
    parts.push({ text: url, href: url })
    last = start + url.length
  }
  if (last < body.length) parts.push({ text: body.slice(last) })
  return parts
}
