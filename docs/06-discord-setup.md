# 06. 디스코드 알림·자동 리마인더 설정

디스코드 알림과 참석 리마인더는 **Edge Function 하나(`discord-dispatch`)** 를 1분마다 호출하는 방식으로 동작합니다.
이 함수가 ① 자동 리마인더를 대기열에 넣고 ② 대기 중인 알림을 디스코드 웹훅으로 보냅니다.
(앱 안 알림 센터는 이 설정 없이도 동작하고, 디스코드로 보내는 부분만 이 설정이 필요합니다.)

## 1. 마이그레이션 적용
`supabase/migrations/20261202000014_discord_reminders.sql` 을 SQL Editor에서 실행합니다. (11 → 12 → 13 → 14 순서)

## 2. Supabase CLI 준비
```bash
npm install -g supabase        # 또는 npx supabase …
supabase login
supabase link --project-ref <프로젝트 ref>   # URL의 https://<ref>.supabase.co 부분
```

## 3. 비밀값 등록과 배포
`DISPATCH_SECRET`은 이 함수를 아무나 호출하지 못하게 하는 긴 임의 문자열입니다. (예: `openssl rand -hex 32`)
```bash
supabase secrets set DISPATCH_SECRET=<임의의 긴 문자열>
supabase functions deploy discord-dispatch --no-verify-jwt
```
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`는 Supabase가 함수 안에 자동으로 넣어 주므로 따로 등록하지 않습니다.
service_role 키는 이 함수 안에서만 쓰이고 프런트엔드에는 절대 넣지 않습니다.

## 4. 1분마다 호출하도록 예약 (pg_cron)
대시보드 → Integrations → Cron → Create job
- Schedule: `* * * * *` (매분)
- Type: Supabase Edge Function → `discord-dispatch`, Method `POST`
- HTTP Headers: `x-dispatch-secret` = 위에서 정한 `DISPATCH_SECRET`

CLI·SQL로 하려면 `pg_net`으로 같은 요청을 보내는 `cron.schedule`을 쓰면 됩니다.

## 5. 공대에서 연결
공대 화면 → **디스코드** 탭(공대장 또는 권한을 받은 부공대장) → 디스코드 채널의 웹후크 주소를 붙여 넣고 저장합니다.
- 주소는 저장 후 화면에 다시 나오지 않습니다 (끝 4자리만 표시).
- 전송 결과는 같은 화면의 "전송 내역"에서 보고, 5번 실패한 항목은 "다시 보내기"로 재시도합니다.

## 동작 규칙
| 알림 | 시점 |
|---|---|
| 새 일정 / 일정 취소 / 새 공지 / 레이드 클리어 | 일어나는 즉시 대기열에 들어가 1분 안에 전송 |
| 미응답 리마인더 | 시작 24시간 안으로 들어온 일정, 아직 응답하지 않은 공대원 (앱 알림 + 디스코드) |
| 곧 시작 | 시작 1시간 안으로 들어온 일정, 참석·부분 참석으로 답한 공대원 (앱 알림 + 디스코드) |

- 같은 일정의 같은 리마인더는 한 번만 보냅니다 (`attendance_reminders`). 이미 마감했거나 취소된 일정은 보내지 않습니다.
- 전송 실패는 1·4·9·16분 간격으로 다시 시도하고, 5번째 실패에 `FAILED`가 됩니다.
- 본문에 `@everyone`이 섞여도 실제 멘션은 일어나지 않습니다 (`allowed_mentions`).
- 반복 일정은 첫 회차에서만 새 일정 알림을 보냅니다.

## 보안 메모
- `discord_integrations`는 RLS만 켜고 정책과 권한을 주지 않아 클라이언트가 조회할 수 없습니다.
- `dispatch_*` 함수는 `service_role`에만 실행 권한이 있습니다.
- 웹훅 주소가 유출되면 디스코드에서 웹후크를 삭제하고 새로 만들어 교체하세요.
