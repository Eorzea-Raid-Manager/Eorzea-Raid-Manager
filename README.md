# Eorzea Raid Manager

FFXIV 레이드 공대 통합 관리 플랫폼 (서비스명은 가제). 계획 문서는 [`docs/`](docs)에 있습니다.

## 기술 스택
React · TypeScript · Vite · Tailwind CSS · React Router · TanStack Query · React Hook Form · Zod · Supabase

## 시작하기

```bash
npm install
cp .env.example .env.local   # 윈도우: copy .env.example .env.local
npm run dev
```

`.env.local` 에는 Supabase 대시보드 → Project Settings → API 의 값을 넣습니다.

| 변수 | 설명 |
|---|---|
| `VITE_SUPABASE_URL` | 프로젝트 URL |
| `VITE_SUPABASE_ANON_KEY` | anon(public) 키. 공개되어도 안전하며 접근 제어는 RLS가 담당 |
| `VITE_APP_NAME` | 서비스 이름 (한 곳에서 변경) |

> `service_role` 키와 디스코드 웹훅 URL은 절대 `VITE_` 변수로 두지 않습니다.

## 데이터베이스 설정

`supabase/migrations/` 의 SQL을 번호 순서대로 적용합니다. (`0007_storage_avatars.sql`은 Supabase Storage가 있어야 하므로 Supabase에서만 실행)

- **Supabase CLI 사용 시**: `supabase link --project-ref <ref>` → `supabase db push`
- **대시보드 사용 시**: SQL Editor에 파일 내용을 순서대로 붙여넣어 실행

Authentication → URL Configuration 에서 Site URL을 개발 주소(`http://localhost:5173`)로, Redirect URLs에 `http://localhost:5173/**` 를 추가해야 이메일 인증·비밀번호 재설정 링크가 동작합니다.

## 명령어

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사 + 프로덕션 빌드 |
| `npm run lint` | 린트 (oxlint) |
| `npm test` | 단위 테스트 + DB 권한(RLS) 테스트 |

DB 테스트는 PGlite(메모리 내 PostgreSQL)로 마이그레이션을 적용한 뒤 사용자 역할로 전환해 격리·권한·RPC를 검증합니다. Docker가 필요 없습니다.

## 진행 상황
- Phase 1 (계정·공대·권한·RLS): 구현 완료
- Phase 2 (대시보드·일정·반복·참석·로스터·템플릿): 구현 완료 — 마이그레이션 `0008`, `0009` 추가 적용 필요
- Phase 3 (레이드 진행·공지·통계·.ics·알림 센터·공대 찾기·신고·디스코드·리마인더): 구현 완료 — 마이그레이션 `0011`~`0014` 추가 적용 필요. 디스코드 전송은 Edge Function 배포가 필요해요: [`docs/06-discord-setup.md`](docs/06-discord-setup.md)
- Phase 4 (보안 점검·감사 로그 화면·번들 분할·모바일 점검·배포 설정): 구현 완료 — 마이그레이션 `0015` 추가 적용 필요. 배포 방법은 [`docs/07-deploy.md`](docs/07-deploy.md)
