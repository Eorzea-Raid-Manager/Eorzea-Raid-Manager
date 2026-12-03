import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/Button'
import { TextArea, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { toUserMessage } from '@/lib/errors'
import { INQUIRY_TYPE_LABEL } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { InquiryType } from '@/types/db'
import { useCreateInquiry } from './api'
import { addFiles, currentContext, formatBytes, MAX_FILES } from './files'
import { CONTACT_EMAIL } from '@/lib/config'

const TYPES = Object.keys(INQUIRY_TYPE_LABEL) as InquiryType[]

export function InquiryNewPage() {
  const { user } = useAuth()
  const create = useCreateInquiry(user!.id)
  const navigate = useNavigate()
  const toast = useToast()
  const pick = useRef<HTMLInputElement>(null)
  const [type, setType] = useState<InquiryType>('BUG')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [withContext, setWithContext] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!title.trim()) return setError('제목을 입력해 주세요.')
    if (!body.trim()) return setError('내용을 입력해 주세요.')
    setError(null)
    try {
      const id = await create.mutateAsync({ type, title: title.trim(), body: body.trim(), files, withContext })
      toast.success('문의를 보냈어요.')
      navigate(`/inquiries/${id}`)
    } catch (e) { setError(toUserMessage(e)) }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <PageHeader title="문의·버그 신고" description="보통 하루 이틀 안에 답변드려요. 답변이 오면 알림으로 알려 드려요."
        actions={<Link to="/inquiries" className="text-sm">내 문의 보기</Link>} />
      <form onSubmit={(e) => { e.preventDefault(); void submit() }} className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">문의 유형</legend>
          <div className="flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <label key={t} className={cn('flex min-h-11 cursor-pointer items-center rounded-sm border px-4 text-sm has-[:focus-visible]:outline',
                type === t ? 'border-gold font-bold text-gold' : 'border-elevated text-ink')}>
                <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
                {INQUIRY_TYPE_LABEL[t]}
              </label>
            ))}
          </div>
        </fieldset>
        <TextInput label="제목" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
        <TextArea label="내용" rows={7} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)}
          hint={type === 'BUG' ? '어디서 무엇을 눌렀고, 어떻게 됐는지 적어 주시면 찾기 쉬워요. (' + body.length + '/2000)' : `${body.length}/2000`} />

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">첨부 파일 <span className="text-xs font-normal text-muted">· 이미지 {MAX_FILES}개까지, 한 장당 5MB</span></p>
          {files.length > 0 && (
            <ul className="border-t border-elevated">
              {files.map((f, i) => (
                <li key={f.name + i} className="flex min-h-11 items-center gap-3 border-b border-elevated text-sm">
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="font-mono text-xs tabular-nums text-muted">{formatBytes(f.size)}</span>
                  <button type="button" className="min-h-11 cursor-pointer px-2 text-muted hover:text-ink" onClick={() => setFiles(files.filter((_, j) => j !== i))}>삭제</button>
                </li>
              ))}
            </ul>
          )}
          <input ref={pick} type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" tabIndex={-1} aria-label="첨부 파일 선택"
            onChange={(e) => {
              const r = addFiles(files, Array.from(e.target.files ?? []))
              setFiles(r.files); setError(r.error); e.target.value = ''
            }} />
          <div><Button variant="secondary" size="sm" onClick={() => pick.current?.click()} disabled={files.length >= MAX_FILES}>파일 선택</Button></div>
        </div>

        <div className="flex flex-col gap-1.5 border-y border-elevated py-4 text-sm">
          <label className="flex min-h-9 cursor-pointer items-center gap-3">
            <input type="checkbox" checked={withContext} onChange={(e) => setWithContext(e.target.checked)} className="size-4 accent-[var(--color-gold)]" />
            접속 환경 정보를 함께 보내기
          </label>
          <p className="pl-7 text-xs leading-relaxed text-muted">보는 중인 화면 주소와 브라우저 종류만 보내요. 계정 정보나 비밀번호는 보내지 않아요.</p>
          {withContext && (
            <details className="pl-7 text-xs text-muted">
              <summary className="cursor-pointer text-gold">보낼 내용 미리 보기</summary>
              <dl className="mt-2 grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-1">
                <dt>화면</dt><dd className="break-all font-mono">{currentContext().url}</dd>
                <dt>브라우저</dt><dd className="break-all">{currentContext().agent}</dd>
              </dl>
            </details>
          )}
        </div>

        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" loading={create.isPending}>보내기</Button>
          <span className="text-xs leading-relaxed text-muted">하루 5건까지 보낼 수 있어요. 문의 내용은 처리한 지 1년이 지나면 삭제돼요.</span>
        </div>
      </form>
      <p className="text-xs text-muted">로그인이 안 되는 경우에는 {CONTACT_EMAIL} 으로 보내 주세요.</p>
    </div>
  )
}
