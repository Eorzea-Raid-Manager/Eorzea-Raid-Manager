import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCreateParty, useJobs, useTimeSlots } from './api'
import { EMPTY_PARTY, PartyForm } from './PartyForm'

export function CreatePartyPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const jobs = useJobs()
  const slots = useTimeSlots()
  const create = useCreateParty(user!.id)

  if (jobs.isLoading || slots.isLoading) return <LoadingBlock />
  if (jobs.isError || slots.isError) return <ErrorNotice error={jobs.error ?? slots.error} />

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <PageHeader title="공대 만들기" description="만든 사람이 공대장이 되고, 나중에 다른 공대원에게 위임할 수 있어요." />
      <PartyForm defaults={EMPTY_PARTY} jobs={jobs.data ?? []} slots={slots.data ?? []} submitLabel="공대 만들기"
        onSubmit={async (values) => {
          try {
            const id = await create.mutateAsync(values)
            toast.success('공대를 만들었어요.')
            navigate(`/parties/${id}`)
          } catch (e) {
            toast.error(toUserMessage(e))
            return false
          }
        }} />
    </div>
  )
}
