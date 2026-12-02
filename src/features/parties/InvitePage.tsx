import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button, buttonClass } from '@/components/ui/Button'
import { TextArea } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { toUserMessage } from '@/lib/errors'
import { INVITE_REASON_LABEL, PARTY_TYPE_LABEL } from '@/lib/labels'
import { useInvitePreview, useMyParties, useRequestJoin } from './api'

/** 초대 링크로 들어온 사용자가 공대 소개를 보고 가입을 신청하는 화면 */
export function InvitePage() {
  const { token = '' } = useParams()
  const { user } = useAuth()
  const toast = useToast()
  const preview = useInvitePreview(token)
  const mine = useMyParties(user!.id)
  const join = useRequestJoin(user!.id)
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)

  if (preview.isLoading || mine.isLoading) return <LoadingBlock />
  if (preview.isError) return <ErrorNotice error={preview.error} onRetry={() => preview.refetch()} />

  const p = preview.data
  const alreadyMember = mine.data?.some((m) => m.party.id === p?.party_id)

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="text-2xl font-bold">공대 초대</h1>

      {!p || !p.party_id ? (
        <p className="text-sm text-muted">{INVITE_REASON_LABEL.NOT_FOUND}</p>
      ) : (
        <>
          <div className="border-y border-elevated py-5">
            <p className="text-xl font-bold">{p.name}</p>
            <p className="mt-1 text-sm text-muted">{p.type && PARTY_TYPE_LABEL[p.type]} · {p.member_count}/{p.max_members}명</p>
            {p.intro && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">{p.intro}</p>}
          </div>

          {alreadyMember ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted">이미 이 공대의 공대원이에요.</p>
              <Link to={`/parties/${p.party_id}`} className={buttonClass('primary')}>공대로 이동</Link>
            </div>
          ) : done ? (
            <div role="status" className="flex flex-col items-start gap-3">
              <p className="text-sm leading-relaxed">가입 신청을 보냈어요. 공대장이나 부공대장이 승인하면 공대 목록에 나타나요.</p>
              <Link to="/parties" className={buttonClass('secondary')}>내 공대 목록으로</Link>
            </div>
          ) : !p.valid ? (
            <p role="alert" className="text-sm text-danger">{p.reason ? INVITE_REASON_LABEL[p.reason] : '지금은 가입할 수 없어요.'}</p>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={async (e) => {
              e.preventDefault()
              try {
                await join.mutateAsync({ token, message: message.trim() })
                setDone(true)
              } catch (err) { toast.error(toUserMessage(err)) }
            }}>
              <TextArea label="공대장에게 한마디 (선택)" maxLength={200} value={message}
                hint="주 직업, 가능한 시간대 등을 적으면 승인에 도움이 돼요." onChange={(e) => setMessage(e.target.value)} />
              <div><Button type="submit" loading={join.isPending}>가입 신청</Button></div>
            </form>
          )}
        </>
      )}
    </div>
  )
}
