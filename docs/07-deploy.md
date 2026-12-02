# 07. 배포와 환경 분리

## 환경 구성
| 환경 | Supabase 프로젝트 | 프런트 주소 | 용도 |
|---|---|---|---|
| 개발 | 개발용 프로젝트 | `http://localhost:5173` | 로컬 개발·실험 |
| 운영 | 운영용 프로젝트 | 실제 도메인 | 실사용자 데이터 |

- **프로젝트를 둘로 나누세요.** 개발 중 지운 데이터나 실험용 SQL이 운영 데이터에 닿지 않게 하기 위해서예요.
- 지금 쓰는 프로젝트(`eorzea-raid-manager`)를 개발용으로 두고, 배포 직전에 운영용 프로젝트를 새로 만드는 걸 권장해요.
- 환경별로 `.env.local`(개발) 또는 호스팅 서비스의 환경 변수(운영)만 바꾸면 돼요. 코드는 그대로예요.

## 운영 프로젝트 준비 체크리스트
1. Supabase에서 새 프로젝트 생성 (지역은 Northeast Asia (Seoul) 권장)
2. SQL Editor에서 `supabase/setup-all.sql` 전체를 **한 번만** 실행 (이미 적용한 프로젝트에서는 실행하지 않음)
3. Authentication → URL Configuration
   - Site URL: 운영 도메인 (예: `https://example.com`)
   - Redirect URLs: `https://example.com/**`
4. Authentication → Providers → Email: 운영에서는 **Confirm email 켜기**
5. Authentication → Rate Limits 확인, 필요하면 비밀번호 최소 길이 상향
6. Storage 버킷(`avatars`)이 만들어졌는지 확인 (`0007` 마이그레이션)
7. 디스코드 연동을 쓸 경우 `docs/06-discord-setup.md`를 **운영 프로젝트**에서 다시 진행 (Edge Function 배포, `DISPATCH_SECRET`, Cron)
8. 첫 운영 계정으로 가입 후 플랫폼 관리자 등록이 필요하면 SQL Editor에서 직접 등록 (코드로는 불가)

## 프런트 배포 (정적 호스팅)
빌드 결과(`dist/`)만 올리면 되는 정적 사이트예요. 아래 중 아무 곳이나 써도 돼요.

| 서비스 | 빌드 명령 | 출력 폴더 | 설정 파일 |
|---|---|---|---|
| Vercel | `npm run build` | `dist` | `vercel.json` (리라이트·보안 헤더 포함) |
| Netlify / Cloudflare Pages | `npm run build` | `dist` | `public/_redirects`, `public/_headers` (빌드 때 `dist`로 복사됨) |

공통 환경 변수 (호스팅 서비스 설정 화면에 입력)
- `VITE_SUPABASE_URL` = 운영 프로젝트 URL (`https://<ref>.supabase.co`, 뒤에 경로를 붙이지 않음)
- `VITE_SUPABASE_ANON_KEY` = 운영 프로젝트의 publishable(anon) 키
- `VITE_APP_NAME` = 서비스 이름

> `VITE_` 변수는 브라우저에 그대로 노출돼요. `service_role`·secret 키와 디스코드 웹훅 주소는 절대 넣지 않습니다.

SPA라서 `/parties/...` 같은 주소로 직접 들어와도 `index.html`이 열리도록 리라이트가 필요해요. 위 설정 파일에 들어 있어요.

## 보안 헤더
`_headers` / `vercel.json`에 들어 있는 값이에요.
- CSP: 스크립트는 같은 출처만, 연결은 Supabase만 허용해요. Google Fonts를 쓰므로 스타일·폰트 출처를 열어 뒀어요.
- 다른 외부 서비스(분석 도구, 이미지 CDN 등)를 붙이면 CSP에 그 도메인을 추가해야 해요.
- CSP를 바꾼 뒤에는 배포 환경에서 브라우저 콘솔에 `Refused to ...` 오류가 없는지 확인해요.

## 배포 전 점검
- [ ] `npm test`, `npm run lint`, `npm run build` 통과
- [ ] 운영 프로젝트에 마이그레이션 전체 적용 (순서·중복 실행 주의)
- [ ] Auth Site URL / Redirect URLs를 운영 도메인으로 설정
- [ ] 이메일 인증 켜기, 가입·비밀번호 재설정 메일이 실제로 오는지 확인
- [ ] 호스팅 환경 변수가 운영 프로젝트 값인지 확인
- [ ] 두 번째 계정으로 공대 격리(다른 공대 데이터가 안 보임) 확인
- [ ] 이용약관·개인정보처리방침 준비 (정책 문서 `05-operations-policy.md` 하단 참고)
- [ ] 운영에서 쓰는 SMTP 설정 (Supabase 기본 메일은 발송량이 매우 적음)

## 알려진 한계
- 공개 공대 검색의 요청 횟수 제한(Edge Function)은 아직 없어요.
- 신고를 처리하는 관리자 화면, 긴급 사유의 임시 숨김, 제재 기능은 아직 없어요.
- 탈퇴·계정 삭제 시 데이터 보관 정책(정책 문서 5장)은 코드로 구현되지 않았어요.

## 추가 설정 (2026-12)
- Vercel 환경 변수 `VITE_CONTACT_EMAIL`(개인정보 문의 메일), 선택으로 `VITE_OPERATOR_NAME` 추가 후 재배포
- 직업 아이콘은 `https://v2.xivapi.com`에서 불러오므로 CSP `img-src`에 허용해 두었음 (vercel.json, public/_headers)
- 마이그레이션은 SQL Editor에서 번호 순서대로 한 개씩 실행 (setup-all.sql은 최초 1회용)
- 계정 정지는 이미 발급된 로그인 토큰이 만료(최대 1시간)된 뒤 완전히 적용됨
- 마이그레이션 21번(데이터 보관): pg_cron이 있으면 매일 03:17 KST에 자동 등록. 없으면 `select public.run_retention()`을 service_role로 하루 한 번 호출
- 마이그레이션 22번(알림 추가·초대 미리보기·캘린더 구독): `api/` 폴더의 Vercel 함수 2개가 함께 배포됨. `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 환경 변수를 그대로 사용 (service_role 키는 쓰지 않음)
  - 초대 링크: 미리보기 봇(디스코드·카카오톡 등)이 `/invite/<토큰>`을 열면 `api/invite-og`가 응답
  - 캘린더 구독: `/cal/<토큰>.ics` → `api/calendar`
