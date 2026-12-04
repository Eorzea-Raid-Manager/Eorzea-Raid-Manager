# Eorzea Raid Manager

파이널판타지 14 레이드 공대를 위한 운영 도구입니다. 디스코드 스레드와 메모장에 흩어지던 일정 조율, 참석 확인, 고정 로스터, 트라이 기록을 한 곳에서 관리합니다. 화면은 한국어, 시간은 서울(KST) 기준입니다.

- 서비스: https://www.eorzearaid.com
- 문의: ybs8624@naver.com · 게임 안 서늬@톤베리

## 기능

| 영역 | 내용 |
|---|---|
| 계정 | 이메일 가입(메일 인증), 카카오 로그인(이메일 없이 닉네임만), 직접 탈퇴, 이용약관·개인정보처리방침 |
| 공대 | 만들기, 초대 링크, 가입 신청·승인, 역할(공대장/부공대장/공대원)과 기능별 권한, 공개 공대 찾기, 예비 인원 |
| 일정 | 월간 캘린더, 반복 일정, 지난 일정에서 불러오기, 참석 응답(부분 참석 포함), 대시보드에서 바로 응답, 일정 후보 투표 후 확정, `.ics` 내보내기와 캘린더 구독 |
| 로스터 | 자리별 공대원·직업 지정, 대타·외부 대타 후보 추천, 텍스트 복사, 지난 일정 복사, 편성 템플릿, 읽기 전용 공유 링크 |
| 레이드 | 진행 현황, 트라이 기록, 층별 공략 메모, 장비 분배 기록 |
| 소통 | 공지, 알림 센터와 알림 종류별 끄기, 디스코드 웹훅 알림과 참석 리마인더 |
| 운영 | 신고 처리, 계정 정지, 가입자 관리(관리자 페이지), 변경 기록 |
| 공대 관리 | 보관 켜기/끄기, 3일 유예 후 삭제(그 안에 취소 가능) |

직업은 게임 이미지 대신 역할(탱커·힐러·근거리·원거리 물리·원거리 마법)별로 직접 그린 마크와 직업 이름으로 표시합니다.

## 기술 스택

React 19 · TypeScript · Vite · Tailwind CSS v4 · React Router · TanStack Query · React Hook Form · Zod · Supabase(PostgreSQL, Auth, Storage, Edge Functions)

권한은 화면이 아니라 데이터베이스가 지킵니다. 모든 테이블은 RLS로 기본 차단되어 있고, 쓰기는 권한을 검사하는 RPC(`security definer`) 함수로만 가능합니다. 이 규칙은 `supabase/tests`의 테스트가 계속 검증합니다.

## 시작하기

```bash
npm install
cp .env.example .env.local   # 윈도우: copy .env.example .env.local
npm run dev
```

| 변수 | 설명 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase 프로젝트 URL |
| `VITE_SUPABASE_ANON_KEY` | anon(public) 키. 공개돼도 안전하며 접근 제어는 RLS가 담당 |
| `VITE_ENABLE_KAKAO_LOGIN` | `true`면 로그인·가입 화면에 카카오 버튼 표시 (기본 꺼짐) |
| `VITE_ENABLE_DISCORD_DM` | `true`면 계정 설정에 디스코드 개인 알림 연동 표시 (기본 꺼짐, 봇 설정 후) |
| `VITE_DISCORD_SERVER_INVITE` | 봇이 있는 디스코드 서버 초대 주소 (선택) |
| `VITE_APP_NAME` | 서비스 이름 |
| `VITE_OPERATOR_NAME` | 약관·방침에 표시할 운영자 이름 (기본값 있음) |
| `VITE_CONTACT_EMAIL` | 문의 이메일 (기본값 `ybs8624@naver.com`) |
| `VITE_CONTACT_INGAME` | 게임 안 문의처 (기본값 `서늬@톤베리`) |

> `service_role` 키와 디스코드 웹훅 주소는 절대 `VITE_` 변수로 두지 않습니다. Edge Function 시크릿으로만 설정합니다.

## 데이터베이스

`supabase/migrations/`의 SQL을 번호 순서대로 적용합니다.

- Supabase CLI: `supabase link --project-ref <ref>` → `supabase db push`
- 대시보드: SQL Editor에 파일을 **한 개씩, 번호 순서대로** 붙여넣어 실행
- `supabase/setup-all.sql`은 빈 프로젝트에 처음 한 번만 쓰는 통합본입니다. 이미 적용한 프로젝트에는 다시 실행하지 마세요.

최근 추가된 마이그레이션은 다음과 같습니다. 이미 운영 중인 프로젝트는 아직 적용하지 않은 번호만 실행합니다.

| 번호 | 내용 |
|---|---|
| 23 | 알림 종류별 끄기 (`notification_prefs`) |
| 24 | 카카오 등 이메일 없는 가입 대응 (`handle_new_user` 보강) |

### 인증 설정 (Supabase 대시보드)

1. **URL Configuration**: Site URL은 `https://www.eorzearaid.com`, Redirect URLs에 `https://www.eorzearaid.com/**`, `https://eorzearaid.com/**`, `http://localhost:5173/**`를 등록합니다. 이메일 인증·비밀번호 재설정 링크가 여기로 돌아옵니다.
2. **SMTP**: 기본 메일 발송은 한도가 매우 낮아 커스텀 SMTP를 씁니다. Resend에 도메인(`eorzearaid.com`)을 인증하고, Authentication → SMTP Settings에 `smtp.resend.com`, 포트 465, 사용자 `resend`, 비밀번호는 Resend API 키를 입력합니다. API 키는 Supabase 설정에만 넣고 코드나 `.env`에는 두지 않습니다. 무료 플랜은 하루 100통, 한 달 3,000통이며 가입 인증·재발송·비밀번호 재설정이 함께 씁니다.
3. **Kakao 로그인**: 카카오 개발자 콘솔에서 카카오 로그인을 켜고 Redirect URI에 `https://<프로젝트 ID>.supabase.co/auth/v1/callback`을 등록합니다. 동의항목은 닉네임(`profile_nickname`)만 설정합니다. Supabase → Providers → Kakao에 REST API 키와 Client Secret을 넣고 **Allow users without an email**을 켠 뒤 저장합니다. 그다음 Vercel에 `VITE_ENABLE_KAKAO_LOGIN=true`를 넣고 재배포합니다.
4. **관리자 지정**: `insert into public.platform_admins (user_id) values ('<내 user id>');` (SQL로만 가능)
5. 디스코드 알림을 쓸 경우 [`docs/06-discord-setup.md`](docs/06-discord-setup.md), 개인 알림(DM)은 [`docs/08-discord-dm-setup.md`](docs/08-discord-dm-setup.md)

카카오 계정에는 이메일과 비밀번호가 없어서, 같은 사람이 이메일로 가입한 계정과 합쳐지지 않고 별도 계정이 됩니다. 소셜 로그인으로 처음 들어온 사용자는 약관 동의 화면(`/agree`)을 거치며, 동의 시각은 `user_metadata.terms_agreed_at`에 저장됩니다.

### 데이터 보관과 자동 정리

운영 정책 5장의 보관 기간을 `public.run_retention()` 함수가 하루 한 번 처리합니다. (마이그레이션 21번이 pg_cron을 지원하는 프로젝트에서는 매일 03:17 KST에 자동 등록합니다.)

| 대상 | 규칙 |
|---|---|
| 삭제 예약된 공대 | 요청 3일 후 영구 삭제 (공대장이 취소 가능) |
| 신고 기록 | 처리 완료 1년 후 삭제. `platform_reports.retention_hold = true`면 보관 연장 |
| 삭제한 공지 | 30일간 숨김 상태로 두었다가 완전 삭제 |
| 탈퇴한 사용자의 참석 기록 | 계정 연결을 끊고 익명으로 통계에만 남김 |

pg_cron을 쓸 수 없다면 Supabase 대시보드의 스케줄 기능이나 Edge Function으로 `select public.run_retention()`을 service_role 권한으로 매일 호출하세요.

## 명령어

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사 + 프로덕션 빌드 |
| `npm run lint` | 린트 (oxlint) |
| `npm test` | 단위 테스트 + DB 권한(RLS) 테스트 |

DB 테스트는 PGlite(메모리 내 PostgreSQL)에 마이그레이션을 적용한 뒤 사용자 역할로 전환해 격리·권한·RPC를 검증합니다. Docker가 필요 없습니다.

## 배포

Vercel에 저장소를 연결하고 환경 변수를 등록합니다. 도메인은 `www.eorzearaid.com`을 기준 주소로 쓰고, 루트 도메인(`eorzearaid.com`)은 www로 리다이렉트합니다. 보안 헤더(CSP 등)는 `vercel.json`에 있습니다. 자세한 절차는 [`docs/07-deploy.md`](docs/07-deploy.md)를 보세요.

Vercel Hobby 플랜은 비상업 용도로 제한되므로, 수익이 생기는 운영으로 바뀌면 플랜을 확인하세요. Supabase는 일일 백업이 포함되는 Pro 플랜을 권장합니다.

## 폴더

```
src/features/   기능별 화면과 API (parties, schedules, raid, loot, polls, share, admin ...)
src/lib/        시간·권한·라벨·오류 문구 같은 공용 로직
supabase/       migrations(스키마·RLS·RPC), tests(권한 테스트), functions(Edge Function)
api/            Vercel 함수 (초대 링크 미리보기, 캘린더 구독)
docs/           기획·DB·화면·운영 정책·배포 문서
```

## 알아 둘 점

- 이용약관과 개인정보처리방침은 개발 기준 초안입니다. 공개 서비스로 운영하기 전에 검토하세요.
- 직업 마크는 직접 그린 도형이라 같은 역할의 직업은 모양이 같습니다. 그래서 직업 이름을 항상 함께 표시합니다.
- 계정 정지는 이미 발급된 로그인 토큰이 만료되는 최대 1시간 뒤에 완전히 적용됩니다.
- 이메일 가입은 인증을 마쳐야 로그인할 수 있습니다. 인증하지 않은 계정은 로그인이 되지 않으며, 같은 이메일로 다시 가입하면 인증 메일이 다시 발송됩니다.
- 비공식 팬 프로젝트이며 SQUARE ENIX와 무관합니다.
