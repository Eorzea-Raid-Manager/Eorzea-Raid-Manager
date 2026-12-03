import { describe, expect, it } from 'vitest'
import { addFiles, formatBytes, MAX_BYTES } from './files'

const file = (name: string, type = 'image/png', size = 1000) => new File([new Uint8Array(size)], name, { type })

describe('addFiles', () => {
  it('이미지를 3개까지 받는다', () => {
    const r = addFiles([], [file('a.png'), file('b.jpg', 'image/jpeg'), file('c.webp', 'image/webp')])
    expect(r.files).toHaveLength(3)
    expect(r.error).toBeNull()
  })
  it('4번째 파일은 거절한다', () => {
    const r = addFiles([file('a.png'), file('b.png'), file('c.png')], [file('d.png')])
    expect(r.files).toHaveLength(3)
    expect(r.error).toMatch(/3개/)
  })
  it('이미지가 아닌 파일과 5MB를 넘는 파일은 거절한다', () => {
    expect(addFiles([], [file('a.pdf', 'application/pdf')]).files).toHaveLength(0)
    expect(addFiles([], [file('a.exe', 'application/octet-stream')]).error).toMatch(/이미지/)
    const big = addFiles([], [file('big.png', 'image/png', MAX_BYTES + 1)])
    expect(big.files).toHaveLength(0)
    expect(big.error).toMatch(/5MB/)
  })
  it('받을 수 있는 파일만 남긴다', () => {
    const r = addFiles([], [file('a.pdf', 'application/pdf'), file('b.png')])
    expect(r.files.map((f) => f.name)).toEqual(['b.png'])
  })
})

describe('formatBytes', () => {
  it('KB와 MB로 보여 준다', () => {
    expect(formatBytes(412 * 1024)).toBe('412KB')
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5MB')
    expect(formatBytes(10)).toBe('1KB')
  })
})
