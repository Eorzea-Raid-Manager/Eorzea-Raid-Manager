import { useMemo, useState, type FormEvent } from 'react'
import { JobIcon } from '@/components/common/JobIcon'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SelectInput, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { usePartyContext } from '@/features/parties/PartyContext'
import { useJobs } from '@/features/parties/api'
import { useRaidProgress } from '@/features/raid/api'
import { toUserMessage } from '@/lib/errors'
import { LOOT_SLOT_LABEL, LOOT_VIA_LABEL } from '@/lib/labels'
import { downloadCsv, lootCsv } from '@/lib/csv'
import { can } from '@/lib/permissions'
import { todayKey } from '@/lib/schedule'
import type { LootRecord, LootSlot, LootVia } from '@/types/db'
import { ItemCombobox, ItemIcon } from './ItemCombobox'
import { useDeleteLoot, useLoot, useSaveLoot, useSetLootDelivered, type LootInput } from './api'

const SLOTS = Object.keys(LOOT_SLOT_LABEL) as LootSlot[]
const VIAS = Object.keys(LOOT_VIA_LABEL) as LootVia[]
type Filter = 'ALL' | 'PENDING' | 'DONE'
const FILTERS: { id: Filter; label: string }[] = [{ id: 'ALL', label: '전체' }, { id: 'PENDING', label: '대기만' }, { id: 'DONE', label: '지급 완료' }]

export function LootPage() {
  const { party, members, myRole, permissions } = usePartyContext()
  const canEdit = can(myRole, permissions, 'RAID_EDIT') && !party.archived_at
  const loot = useLoot(party.id)
  const [editing, setEditing] = useState<LootInput | null>(null)
  const [who, setWho] = useState('')
  const [confirm, setConfirm] = useState<LootRecord | null>(null)
  const del = useDeleteLoot(party.id)
  const deliver = useSetLootDelivered(party.id)
  const jobs = useJobs()
  const raidList = useRaidProgress(party.id)
  const [filter, setFilter] = useState<Filter>('ALL')
  const toast = useToast()

  const rows = loot.data ?? []
  const counts = useMemo(() => {
    const m = new Map<string, { name: string; n: number; last: string }>()
    for (const r of rows) {
      const k = r.recipient_user_id ?? r.recipient_name
      const cur = m.get(k) ?? { name: r.recipient_name, n: 0, last: r.obtained_on }
      cur.n += 1
      if (r.obtained_on > cur.last) cur.last = r.obtained_on
      m.set(k, cur)
    }
    return [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ko'))
  }, [rows])

  if (loot.isLoading) return <LoadingBlock />
  if (loot.error) return <ErrorNotice error={loot.error} onRetry={() => loot.refetch()} />

  const byWho = who ? rows.filter((r) => (r.recipient_user_id ?? r.recipient_name) === who) : rows
  const done = rows.filter((r) => r.delivered_at).length
  const shown = byWho.filter((r) => filter === 'ALL' || (filter === 'DONE') === !!r.delivered_at)
  const raidNames = new Map((raidList.data ?? []).map((x) => [x.id, `${x.raid_name}${x.floor ? ` ${x.floor}층` : ''}`]))
  const jobName = new Map((jobs.data ?? []).map((j) => [j.code, j.name_ko]))
  const toggle = async (r: LootRecord) => {
    try { await deliver.mutateAsync({ id: r.id, delivered: !r.delivered_at }) } catch (e) { toast.error(toUserMessage(e)) }
  }
  const remove = async () => {
    if (!confirm) return
    try { await del.mutateAsync(confirm.id); toast.success('삭제했어요.'); setConfirm(null) } catch (e) { toast.error(toUserMessage(e)) }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm leading-relaxed text-muted">누가 어떤 장비를 받았는지 기록해 두면 다음 분배를 정할 때 참고할 수 있어요.</p>
        <div className="flex gap-2">
          {rows.length > 0 && <Button variant="secondary" onClick={() => downloadCsv(`${party.name}-장비분배`, lootCsv(rows, (c) => jobName.get(c) ?? c, (id) => raidNames.get(id ?? '') ?? ''))}>CSV 내려받기</Button>}
          {canEdit && !editing && <Button onClick={() => setEditing({ id: null, progress: null, floor: null, item: '', slot: 'WEAPON', recipient: members[0]?.user_id ?? '', date: todayKey(), note: '', via: 'DROP', job: null, icon: null })}>분배 기록</Button>}
        </div>
      </div>

      {editing && <LootForm partyId={party.id} value={editing} onClose={() => setEditing(null)} />}

      {rows.length === 0 && !editing ? (
        <EmptyState title="분배 기록이 없어요" description={canEdit ? '레이드에서 장비를 받으면 기록해 보세요.' : '공대장이 기록하면 여기에 보여요.'} />
      ) : rows.length > 0 && (
        <>
          <section aria-label="지급 현황" className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm"><span className="font-bold text-gold tabular-nums">지급 완료 {done}</span><span className="text-muted"> / 대기 <span className="tabular-nums">{rows.length - done}</span></span></p>
            <div role="group" aria-label="지급 상태" className="flex gap-4 text-sm">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
                  className={`min-h-9 cursor-pointer border-b ${filter === f.id ? 'border-gold text-gold' : 'border-transparent text-muted hover:text-ink'}`}>{f.label}</button>
              ))}
            </div>
          </section>

          <section aria-labelledby="loot-counts">
            <h2 id="loot-counts" className="mb-2 text-sm font-bold">공대원별 획득</h2>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {counts.map((c) => (
                <li key={c.id}>
                  <button type="button" aria-pressed={who === c.id} onClick={() => setWho(who === c.id ? '' : c.id)}
                    className={`min-h-9 cursor-pointer border-b ${who === c.id ? 'border-gold text-gold' : 'border-transparent hover:text-gold'}`}>
                    {c.name} <span className="tabular-nums text-muted">{c.n}</span>
                  </button>
                </li>
              ))}
            </ul>
            {who && <p className="mt-1 text-xs text-muted">선택한 사람의 기록만 보고 있어요. 다시 누르면 전체로 돌아가요.</p>}
          </section>

          <ul className="divide-y divide-elevated border-y border-elevated">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="w-24 shrink-0 text-xs tabular-nums text-muted">{r.obtained_on.replaceAll('-', '.')}</span>
                <Badge tone="muted">{LOOT_SLOT_LABEL[r.slot]}</Badge>
                <span className="text-xs text-muted">{LOOT_VIA_LABEL[r.acquired_via]}</span>
                <span className="min-w-0 flex-1 basis-40 break-words">
                  <span className="inline-flex items-center gap-2 align-middle">{r.item_icon ? <ItemIcon icon={r.item_icon} /> : null}<span className="font-medium">{r.item_name}</span></span>{r.floor ? <span className="text-xs text-muted"> · {r.floor}층</span> : null}
                  {r.note && <span className="block text-xs text-muted">{r.note}</span>}
                </span>
                <span className="flex items-center gap-1 text-sm text-gold">
                  {r.job_code && <JobIcon code={r.job_code} size={16} />}
                  {r.recipient_name}{r.job_code && <span className="text-xs text-muted">({jobName.get(r.job_code) ?? r.job_code})</span>}
                </span>
                {canEdit ? (
                  <button type="button" aria-pressed={!!r.delivered_at} disabled={deliver.isPending} onClick={() => toggle(r)}
                    title={r.delivered_at ? '누르면 지급 체크를 해제해요' : undefined}
                    className={`min-h-9 min-w-20 cursor-pointer border px-2 text-xs ${r.delivered_at ? 'border-gold text-gold' : 'border-elevated text-muted hover:border-gold hover:text-gold'}`}>
                    {r.delivered_at ? '✓ 완료' : '지급 체크'}
                  </button>
                ) : (
                  <span className={`text-xs ${r.delivered_at ? 'text-gold' : 'text-muted'}`}>{r.delivered_at ? '✓ 완료' : '대기'}</span>
                )}
                {canEdit && (
                  <span className="flex gap-1">
                    <button type="button" className="min-h-9 cursor-pointer px-1 text-xs text-muted hover:text-ink"
                      onClick={() => setEditing({ id: r.id, progress: r.raid_progress_id, floor: r.floor, item: r.item_name, slot: r.slot, recipient: r.recipient_user_id ?? '', date: r.obtained_on, note: r.note ?? '', via: r.acquired_via, job: r.job_code, icon: r.item_icon })}>수정</button>
                    <button type="button" className="min-h-9 cursor-pointer px-1 text-xs text-muted hover:text-danger" onClick={() => setConfirm(r)}>삭제</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <ConfirmDialog open={!!confirm} title="분배 기록을 삭제할까요?" danger confirmLabel="삭제" loading={del.isPending} onConfirm={remove} onCancel={() => setConfirm(null)}>
        {confirm?.item_name} · {confirm?.recipient_name}
      </ConfirmDialog>
    </div>
  )
}

function LootForm({ partyId, value, onClose }: { partyId: string; value: LootInput; onClose: () => void }) {
  const { members } = usePartyContext()
  const raids = useRaidProgress(partyId)
  const jobs = useJobs()
  const save = useSaveLoot(partyId)
  const toast = useToast()
  const [v, setV] = useState(value)
  const set = <K extends keyof LootInput>(k: K, x: LootInput[K]) => setV((c) => ({ ...c, [k]: x }))
  const names = new Map(members.map((m) => [m.user_id, m.profiles?.nickname ?? '알 수 없음']))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try { await save.mutateAsync({ ...v, item: v.item.trim() }); toast.success('기록했어요.'); onClose() } catch (err) { toast.error(toUserMessage(err)) }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 border border-elevated bg-surface p-4">
      <h2 className="text-sm font-bold">{v.id ? '분배 기록 수정' : '분배 기록'}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <ItemCombobox value={v.item} icon={v.icon} onText={(t) => setV((c) => ({ ...c, item: t, icon: null }))}
          onPick={(g) => setV((c) => ({ ...c, item: g.name, icon: g.icon, slot: g.slot }))} />
        <SelectInput label="부위" value={v.slot} onChange={(e) => set('slot', e.target.value as LootSlot)}>
          {SLOTS.map((s) => <option key={s} value={s}>{LOOT_SLOT_LABEL[s]}</option>)}
        </SelectInput>
        <SelectInput label="받은 사람" required value={v.recipient} onChange={(e) => set('recipient', e.target.value)}>
          {v.recipient && !names.has(v.recipient) && <option value={v.recipient}>(공대를 떠난 사람)</option>}
          {members.map((m) => <option key={m.user_id} value={m.user_id}>{names.get(m.user_id)}</option>)}
        </SelectInput>
        <SelectInput label="획득 방식" value={v.via} onChange={(e) => set('via', e.target.value as LootVia)}>
          {VIAS.map((x) => <option key={x} value={x}>{LOOT_VIA_LABEL[x]}</option>)}
        </SelectInput>
        <SelectInput label="받는 직업 (선택)" value={v.job ?? ''} onChange={(e) => set('job', e.target.value || null)}>
          <option value="">정하지 않음</option>
          {(jobs.data ?? []).map((j) => <option key={j.code} value={j.code}>{j.name_ko}</option>)}
        </SelectInput>
        <TextInput label="받은 날짜" type="date" required value={v.date} max={todayKey()} onChange={(e) => set('date', e.target.value)} />
        <SelectInput label="레이드 (선택)" value={v.progress ?? ''} onChange={(e) => set('progress', e.target.value || null)}>
          <option value="">연결 안 함</option>
          {(raids.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.raid_name}{r.floor ? ` ${r.floor}층` : ''}</option>)}
        </SelectInput>
        <TextInput label="층 (선택)" type="number" min={1} max={20} value={v.floor ?? ''} onChange={(e) => set('floor', e.target.value ? Number(e.target.value) : null)} />
      </div>
      <TextInput label="메모 (선택)" maxLength={100} value={v.note} placeholder="예: 주사위 최고, 교환으로 양보" onChange={(e) => set('note', e.target.value)} />
      <div className="flex gap-2">
        <Button type="submit" loading={save.isPending} disabled={!v.item.trim() || !v.recipient}>저장</Button>
        <Button type="button" variant="secondary" onClick={onClose}>취소</Button>
      </div>
    </form>
  )
}
