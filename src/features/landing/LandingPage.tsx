import { Link } from 'react-router'
import { buttonClass } from '@/components/ui/Button'
import { ContactLine } from '@/components/common/ContactLine'
import { NoticeBanner } from '@/features/notices/NoticeBanner'
import { useAuth } from '@/features/auth/AuthProvider'
import { APP_NAME } from '@/lib/config'

/**
 * 로그인하지 않은 방문자가 "/"에서 보는 소개 화면.
 * 카드 나열 대신 한 주의 흐름(타임라인)과 역할 표로 기능을 설명합니다.
 */
export function LandingPage() {
  const { session } = useAuth()
  return (
    <div className="min-h-screen break-keep">
      <NoticeBanner />
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Link to="/" className="flex items-baseline gap-2 text-ink">
          <span className="font-display text-[21px] tracking-[0.18em] text-gold">EORZEA</span>
          <span className="text-[18px] text-muted">Raid Manager</span>
        </Link>
        <nav className="flex items-center gap-1">
          {session ? <Link to="/" className={buttonClass('primary', 'sm')}>대시보드로</Link> : (
            <>
              <Link to="/login" className={buttonClass('ghost', 'sm')}>로그인</Link>
              <Link to="/signup" className={buttonClass('primary', 'sm')}>가입하기</Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <Hero />
        <Week />
        <Roles />
        <Start />
        <Faq />
      </main>

      <footer className="border-t border-elevated">
        <div className="mx-auto max-w-5xl space-y-2 px-5 py-8 text-xs leading-relaxed text-muted">
          <p>{APP_NAME}는 플레이어가 만든 비공식 도구이며, SQUARE ENIX와 관련이 없습니다.</p>
          <p>FINAL FANTASY XIV © SQUARE ENIX CO., LTD.</p>
          <ContactLine />
          <p className="flex gap-4 pt-1"><Link to="/notices">공지사항</Link><Link to="/terms">이용약관</Link><Link to="/privacy">개인정보 처리방침</Link></p>
        </div>
      </footer>
    </div>
  )
}

function Hero() {
  return (
    <section className="mx-auto grid max-w-5xl gap-12 px-5 pb-20 pt-10 md:grid-cols-[1.1fr_1fr] md:items-center md:pt-16">
      <div>
        <p className="text-sm text-gold">파이널판타지14 고정 공대용</p>
        <h1 className="mt-4 text-[2rem] font-bold leading-[1.25] tracking-tight md:text-[2.75rem]">
          8명 중
          <br />
          누가 빠지는지
          <br />
          미리 아는 공대.
        </h1>
        <p className="mt-6 max-w-md leading-relaxed text-muted">
          일정과 참석 응답, 로스터, 클리어 기록을 한곳에 모았습니다. 공대장은 덜 묻고, 공대원은 덜 놓칩니다.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link to="/signup" className={buttonClass('primary')}>공대 만들기</Link>
          <Link to="/discover" className={buttonClass('secondary')}>모집 중인 공대 보기</Link>
        </div>
      </div>
      <SchedulePreview />
    </section>
  )
}

const PREVIEW = [
  { day: '화', date: '12.08', time: '21:00', title: '영웅 4층 진행', answered: 8, partial: 1, state: '응답 완료' },
  { day: '목', date: '12.10', time: '21:00', title: '영웅 4층 진행', answered: 6, partial: 0, state: '미응답 2명' },
  { day: '일', date: '12.13', time: '20:30', title: '파밍 · 3층 주간', answered: 3, partial: 0, state: '미응답 5명' },
]

/** 실제 일정 화면을 단순화한 미리보기. 장식이 아니라 "무엇을 보게 되는지"를 보여 줍니다. */
function SchedulePreview() {
  return (
    <figure className="border border-elevated bg-surface" aria-label="일정 화면 예시">
      <div className="flex items-center justify-between border-b border-elevated px-4 py-3">
        <span className="text-sm font-medium">이번 주 일정</span>
        <span className="text-xs text-muted">8명 · 한국 시간</span>
      </div>
      <ul className="divide-y divide-elevated">
        {PREVIEW.map((row) => (
          <li key={row.date} className="grid grid-cols-[3.25rem_1fr_auto] items-center gap-3 px-4 py-4">
            <div className="leading-tight">
              <p className="text-sm font-medium">{row.day}</p>
              <p className="text-xs text-muted tabular-nums">{row.date}</p>
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm">{row.title}</p>
              <p className="mt-0.5 text-xs text-muted tabular-nums">{row.time} 시작</p>
            </div>
            <div className="text-right">
              <p className="text-sm tabular-nums">
                {row.answered}
                <span className="text-muted">/8</span>
              </p>
              <p className={row.state === '응답 완료' ? 'text-xs text-ok' : 'text-xs text-warn'}>{row.state}</p>
            </div>
          </li>
        ))}
      </ul>
      <figcaption className="border-t border-elevated px-4 py-3 text-xs text-muted">
        디스코드를 연결하면 미응답자에게 시작 24시간 전에 한 번 더 알립니다.
      </figcaption>
    </figure>
  )
}

const WEEK = [
  {
    when: '월요일',
    who: '공대장',
    text: '매주 화·목 21시 일정을 반복으로 한 번에 등록합니다. 시작 시간은 모두 한국 시간 기준입니다.',
  },
  {
    when: '월 ~ 화',
    who: '공대원',
    text: '참석, 부분 참석, 불참 중 하나로 응답합니다. 응답하지 않은 사람에게는 24시간 전에 디스코드 알림이 갑니다.',
  },
  {
    when: '화요일 20:00',
    who: '모두',
    text: '시작 1시간 전 알림. 로스터에서 오늘 들어올 직업과 대타를 확인합니다.',
  },
  {
    when: '화요일 23:30',
    who: '공대장',
    text: '진행한 층과 클리어 여부를 기록하고, 다음 주 공지를 상단에 고정합니다.',
  },
  {
    when: '월말',
    who: '공대장',
    text: '출석률 통계를 확인합니다. 공대원은 일정을 휴대폰 캘린더(.ics)로 내보낼 수 있습니다.',
  },
]

function Week() {
  return (
    <section className="border-t border-elevated">
      <div className="mx-auto max-w-5xl px-5 py-20">
        <h2 className="text-xl font-bold md:text-2xl">한 주는 이렇게 흘러갑니다</h2>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
          기능 목록 대신, 화·목 21시에 모이는 공대의 한 주를 따라가 보세요.
        </p>
        <ol className="mt-12 border-l border-elevated">
          {WEEK.map((step) => (
            <li key={step.when} className="relative grid gap-1 pb-10 pl-6 last:pb-0 md:grid-cols-[10rem_1fr] md:gap-8">
              <span className="absolute -left-[3px] top-2 h-[5px] w-[5px] bg-gold" aria-hidden />
              <div>
                <p className="text-sm font-medium tabular-nums">{step.when}</p>
                <p className="text-xs text-muted">{step.who}</p>
              </div>
              <p className="max-w-xl text-sm leading-relaxed text-ink/90">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

const ROLES: { role: string; can: string; note?: string }[] = [
  { role: '공대장', can: '모든 기능. 공대 설정, 권한 배분, 변경 기록 확인' },
  {
    role: '부공대장',
    can: '일정·로스터·참석 관리, 멤버 관리',
    note: '레이드 기록, 공지, 디스코드 알림은 공대장이 켜 줘야 쓸 수 있습니다.',
  },
  { role: '공대원', can: '참석 응답, 일정 확인, 캘린더 내보내기' },
]

function Roles() {
  return (
    <section className="border-t border-elevated bg-surface">
      <div className="mx-auto max-w-5xl px-5 py-20">
        <h2 className="text-xl font-bold md:text-2xl">누가 무엇을 할 수 있나요</h2>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
          권한은 기능 단위로 나뉘어 있어, 공대장이 부공대장에게 필요한 것만 맡길 수 있습니다.
        </p>
        <dl className="mt-10 divide-y divide-elevated border-y border-elevated">
          {ROLES.map((r) => (
            <div key={r.role} className="grid gap-1 py-5 md:grid-cols-[10rem_1fr] md:gap-8">
              <dt className="text-sm font-medium text-gold">{r.role}</dt>
              <dd className="text-sm leading-relaxed">
                {r.can}
                {r.note && <span className="mt-1 block text-xs text-muted">{r.note}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

const STEPS = [
  { title: '가입', text: '이메일로 가입한 뒤 프로필에 캐릭터 이름과 서버를 적어 둡니다.' },
  { title: '공대 만들기', text: '공대 이름과 주 활동 시간을 정합니다. 공개 여부는 나중에 바꿀 수 있습니다.' },
  { title: '초대 링크 보내기', text: '링크를 디스코드에 올리면 공대원이 눌러서 바로 들어옵니다.' },
  { title: '첫 일정 등록', text: '반복 일정으로 등록해 두면 매주 다시 만들 필요가 없습니다.' },
]

function Start() {
  return (
    <section className="border-t border-elevated">
      <div className="mx-auto grid max-w-5xl gap-12 px-5 py-20 md:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 className="text-xl font-bold md:text-2xl">공대장이라면</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            공대원으로 들어갈 공대를 찾는다면, 가입 후 <span className="text-ink">공대 찾기</span>에서 모집 중인
            공대에 가입 신청을 보내면 됩니다.
          </p>
        </div>
        <ol className="space-y-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[2rem_1fr] gap-3">
              <span className="font-display text-gold tabular-nums">{i + 1}</span>
              <div>
                <p className="text-sm font-medium">{s.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

const FAQ = [
  {
    q: '디스코드가 없어도 쓸 수 있나요?',
    a: '네. 모든 알림은 사이트 안 알림 센터에도 쌓입니다. 디스코드 알림은 공대장이 웹훅을 연결했을 때만 갑니다.',
  },
  {
    q: '우리 공대가 공대 찾기에 노출되나요?',
    a: '공대 설정에서 공개로 바꾼 경우에만 보입니다. 공개해도 공대장 정보와 디스코드 주소는 보이지 않습니다.',
  },
  {
    q: '출석률은 어떻게 계산하나요?',
    a: '취소되지 않고 이미 끝난 일정 중, 가입 이후의 일정만 셉니다. 참석과 부분 참석을 출석으로 보고, 응답하지 않은 일정은 결석으로 셉니다.',
  },
  {
    q: '잘못된 공대나 사용자는 어떻게 하나요?',
    a: '공대 찾기와 멤버 목록에서 신고할 수 있습니다. 신고 내용은 운영자만 볼 수 있습니다.',
  },
]

function Faq() {
  return (
    <section className="border-t border-elevated">
      <div className="mx-auto max-w-5xl px-5 py-20">
        <h2 className="text-xl font-bold md:text-2xl">자주 묻는 질문</h2>
        <div className="mt-8 divide-y divide-elevated border-y border-elevated">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
                {f.q}
                <span className="text-muted transition-transform group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="mt-14 flex flex-wrap items-center gap-4">
          <Link to="/signup" className={buttonClass('primary')}>시작하기</Link>
          <span className="text-xs text-muted">가입은 이메일만 있으면 됩니다.</span>
        </div>
      </div>
    </section>
  )
}
