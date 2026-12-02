# 01. 프로젝트 구조

## 기술 스택
- 프론트엔드: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Lucide Icons, React Router, TanStack Query
- 폼/검증: React Hook Form, Zod
- 날짜: date-fns, date-fns-tz (저장은 UTC timestamptz, 표시는 Asia/Seoul)
- 차트: Recharts
- 백엔드: Supabase (PostgreSQL, Auth, Realtime, Edge Functions)
- 외부 데이터: XIVAPI(db1.kr 경유) 직업·아이콘 등 정적 데이터를 서버에서 받아 `jobs` 테이블에 캐시

## 저장소 레이아웃 (제안)
```
.
├─ docs/                      # 계획 문서
├─ public/
├─ src/
│  ├─ app/                    # 라우터, 전역 Provider, 레이아웃
│  ├─ features/               # 기능 단위 모듈
│  │  ├─ auth/                # 로그인, 회원가입, 재설정
│  │  ├─ profile/             # 개인 프로필, 계정 설정
│  │  ├─ parties/             # 공대 생성·가입·설정·공대원 관리
│  │  ├─ schedules/           # 일정, 반복, 캘린더
│  │  ├─ attendance/          # 참석 응답·집계
│  │  ├─ roster/              # 8인 파티 로스터, 드래그앤드롭
│  │  ├─ raids/               # 레이드 진행·트라이 기록
│  │  ├─ stats/               # 통계
│  │  ├─ announcements/       # 공지
│  │  ├─ notifications/       # 알림 센터
│  │  └─ discord/             # 웹훅 연동 설정 (URL은 프론트에 노출하지 않음)
│  ├─ components/ui/          # shadcn/ui 생성 컴포넌트
│  ├─ components/common/      # 공통 UI (빈 상태, 로딩, 확인 모달)
│  ├─ lib/
│  │  ├─ supabase.ts          # 클라이언트 초기화
│  │  ├─ time.ts              # Asia/Seoul 변환 유틸
│  │  ├─ permissions.ts       # 역할별 기능 허용 맵 (UI 표시용, 최종 판단은 서버)
│  │  ├─ errors.ts            # 서버 오류 → 한국어 안내 문구
│  │  ├─ labels.ts            # 화면용 라벨(공대 유형, 역할, 기능)
│  │  └─ invite.ts            # 초대 링크 처리
│  ├─ types/                  # DB 타입 (supabase gen types 결과)
│  └─ styles/
├─ supabase/
│  ├─ migrations/             # 스키마·RLS 마이그레이션 (재현 가능하게 유지)
│  ├─ tests/rls.test.ts       # RLS·RPC 통합 테스트 (PGlite, Docker 불필요)
│  ├─ seed.sql                # 개발용 샘플 데이터
│  └─ functions/
│     ├─ discord-notify/      # 웹훅 전송 (URL은 DB에서만 읽음)
│     └─ job-sync/            # XIVAPI → jobs 캐시 갱신
└─ .env.example               # 키 이름만. 실제 값은 .env.local (커밋 금지)
```

## 원칙
- **권한은 서버에서 결정한다.** 클라이언트가 보낸 `user_id`, `party_id`는 신뢰하지 않고, RLS와 DB 함수에서 `auth.uid()` 기준으로 소속과 역할을 확인한다.
- **기능 모듈은 독립적으로 둔다.** 각 `features/*`는 자기 훅·컴포넌트·스키마 타입만 소유한다. 여러 기능이 공유하는 것만 `components/common`이나 `lib`로 올린다.
- **하드코딩 금지.** 직업명, 포지션 이름, 역할 목록은 DB 참조 테이블에서 가져온다.
- **환경 변수.** Supabase URL과 anon key만 프론트에 둔다. 디스코드 웹훅 URL과 서비스 키는 Edge Function 환경에서만 사용한다.
- **디자인 토큰.** 지시서의 컬러(#111318, #1A1D24, #252A35, #C6A76A 등)는 Tailwind 테마 변수로 등록하고, 컴포넌트에서 직접 hex를 쓰지 않는다.

## UI 컴포넌트 메모
shadcn/ui CLI 대신 같은 방식(Tailwind + class-variance 스타일, `cn()`)의 자체 컴포넌트(`components/ui`)를 사용합니다. 디자인 토큰(`index.css`의 `@theme`)을 그대로 쓰도록 단순하게 유지하기 위해서이며, 필요해지면 `npx shadcn add` 로 개별 컴포넌트를 추가할 수 있습니다.

