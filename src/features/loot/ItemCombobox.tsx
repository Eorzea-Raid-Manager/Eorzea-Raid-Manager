import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { TextInput } from '@/components/ui/Fields'
import { iconUrl, loadGear, searchGear, type GearData, type GearItem } from '@/lib/gear'
import { LOOT_SLOT_LABEL } from '@/lib/labels'

export function ItemIcon({ icon, size = 24 }: { icon: number | null; size?: number }) {
  const [broken, setBroken] = useState(false)
  if (!icon || broken) return <span aria-hidden style={{ width: size, height: size }} className="inline-block shrink-0 bg-elevated" />
  return (
    <img src={iconUrl(icon)} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer"
      onError={() => setBroken(true)} className="shrink-0" />
  )
}

/**
 * 아이템 이름 입력칸. 이름을 치면 한국 클라이언트의 장비 이름이 자동완성으로 나오고, 고르면 부위와 아이콘이 함께 채워져요.
 * 목록을 불러오지 못해도 이름을 직접 입력해 저장할 수 있어요.
 */
export function ItemCombobox({ value, icon, onText, onPick }: {
  value: string; icon: number | null; onText: (text: string) => void; onPick: (item: GearItem) => void
}) {
  const listId = useId()
  const [gear, setGear] = useState<GearData | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const started = useRef(false)

  const start = () => {
    if (started.current) return
    started.current = true
    loadGear().then(setGear).catch(() => { setFailed(true); started.current = false })
  }
  useEffect(() => { setActive(0) }, [value])

  const results = useMemo(() => (gear && open ? searchGear(gear.items, value) : []), [gear, open, value])
  const showList = open && results.length > 0

  const pick = (item: GearItem) => { onPick(item); setOpen(false) }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { setOpen(false); return }
    if (!showList) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % results.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + results.length) % results.length) }
    else if (e.key === 'Enter') { e.preventDefault(); pick(results[active]) }
  }

  return (
    <div className="relative">
      <TextInput label="아이템 이름" required maxLength={60} value={value} autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        hint={failed ? '자동완성을 불러오지 못했어요. 이름을 직접 입력해도 돼요.' : gear ? `한국 클라이언트 ${gear.version} 기준 장비 이름이 나와요. 목록에 없으면 직접 입력해도 돼요.` : '이름을 입력하면 장비 이름이 나와요.'}
        onFocus={() => { start(); setOpen(true) }} onBlur={() => setOpen(false)}
        onChange={(e) => { start(); setOpen(true); onText(e.target.value) }} onKeyDown={onKeyDown} />
      {icon ? <span className="pointer-events-none absolute right-3 top-8"><ItemIcon icon={icon} size={28} /></span> : null}
      {showList && (
        <ul id={listId} role="listbox" aria-label="아이템 이름 후보"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto border border-elevated bg-surface shadow-lg">
          {results.map((r, i) => (
            <li key={r.name} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              // 입력칸이 포커스를 잃기 전에 선택되도록 mousedown에서 처리합니다.
              onMouseDown={(e) => { e.preventDefault(); pick(r) }} onMouseEnter={() => setActive(i)}
              className={`flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm ${i === active ? 'bg-elevated text-gold' : ''}`}>
              <ItemIcon icon={r.icon} />
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <span className="shrink-0 text-xs text-muted">{LOOT_SLOT_LABEL[r.slot]} · {r.level}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
