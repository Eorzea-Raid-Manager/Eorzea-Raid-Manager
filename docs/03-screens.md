# 03. 화면 구조

지시서의 페이지 20개를 라우트로 옮겼습니다. 권한 칸은 접근 가능한 역할입니다.

| # | 화면 | 라우트 | 접근 권한 | 주요 데이터 |
|---|---|---|---|---|
| 1 | 로그인 | `/login` | 비로그인 | auth |
| 2 | 회원가입 | `/signup` | 비로그인 | auth, profiles |
| 3 | 비밀번호 재설정 | `/reset-password` | 비로그인 | auth |
| 4 | 대시보드 | `/` | 로그인 | 다음 일정, 내 응답, 미응답, 공지, 알림 요약 |
| 5 | 내 공대 목록 | `/parties` | 로그인 | party_members, parties |
| 6 | 공대 생성 | `/parties/new` | 로그인 | parties |
| 7 | 공대 상세 | `/parties/:partyId` | 소속 공대원 | parties, 요약 |
| 8 | 스케줄 캘린더 (공대별) | `/parties/:partyId/schedules` | 소속 | schedules, recurrences |
| 9 | 개인 캘린더 (여러 공대 통합) | `/calendar` | 로그인 | 소속 공대 전체 schedules, 겹침 표시 |
| 10 | 일정 상세 | `/schedules/:scheduleId` | 소속 | schedules, attendance 요약, roster 요약 |
| 11 | 일정 생성·수정 | `/parties/:partyId/schedules/new`, `/schedules/:id/edit` | OWNER, SUB_LEADER | schedules, recurrences |
| 12 | 참석 관리 | `/schedules/:scheduleId/attendance` | 본인 응답: 소속 / 집계·대타·마감: OWNER, SUB_LEADER | schedule_attendance |
| 13 | 공대원 관리 | `/parties/:partyId/members` | OWNER, SUB_LEADER (MEMBER_MANAGE 허용 시) | party_members, party_invites |
| 14 | 파티 로스터 | `/schedules/:scheduleId/roster` | 조회: 소속 / 편집: OWNER, SUB_LEADER | roster_assignments, jobs, roster_positions |
| 15 | 레이드 진행 기록 | `/parties/:partyId/raids` | 조회: 소속 / 편집: OWNER, SUB_LEADER | raid_progress, raid_attempts |
| 16 | 통계 | `/parties/:partyId/stats` | 소속 | 집계 뷰 (RPC 권장) |
| 17 | 공지사항 | `/parties/:partyId/announcements` | 조회: 소속 / 작성: OWNER, SUB_LEADER | announcements |
| 18 | 알림 센터 | `/notifications` | 로그인 | notifications |
| 19 | 개인 프로필 | `/me` | 로그인 | profiles, party_members |
| 20 | 공대 설정 | `/parties/:partyId/settings` | OWNER (권한 설정은 OWNER만) | parties, discord_integrations, party_permissions |
| 21 | 편성 템플릿 | `/parties/:partyId/templates` | OWNER, SUB_LEADER | party_templates |
| 22 | 공대 찾기 (공개 공대) | `/parties` (공개 탭) | 로그인 | parties (is_public = true) |
| — | 계정 설정 | `/account` | 로그인 | auth (비밀번호 변경, 탈퇴) |

## 화면 공통 규칙 (지시서 13·14번 반영)
- 모든 페이지는 반응형. 모바일에서 참석 응답, 일정 확인, 공지 열람이 가능해야 함
- 로딩은 스켈레톤, 데이터가 없을 때는 빈 상태 UI와 다음 행동 안내를 표시
- 오류는 원인과 해결 방법을 한 문장으로 표시
- 삭제·취소처럼 되돌리기 어려운 작업은 확인 모달을 거침
- 버튼은 실제 동작(mutation)과 연결됨. 임시 버튼 금지
- 입력값은 Zod 스키마로 검증하고, 서버 측 제약(CHECK, 외래키)도 함께 둠

## 상태 관리
- 서버 데이터: TanStack Query (캐시 키는 `['party', partyId, ...]` 형식으로 통일)
- 실시간 갱신: Supabase Realtime으로 `schedule_attendance`, `roster_assignments`, `notifications` 구독
- 폼 상태: React Hook Form. 전역 상태 라이브러리는 도입하지 않음

## 시안과의 대응
| 시안 파일 | 실제 라우트 |
|---|---|
| Main.dc.html (대시보드) | `/` |
| Schedule.dc.html (스케줄 캘린더) | `/parties/:partyId/schedules` |
| RaidDetail.dc.html (일정 상세·로스터) | `/schedules/:scheduleId`, `/roster` |
| Mobile.dc.html (참석 응답) | `/schedules/:scheduleId/attendance` (모바일 뷰) |

## Phase 2 구현 라우트
| 화면 | 경로 | 비고 |
|---|---|---|
| 대시보드 | `/` | 2주 일정, 응답 필요, 시간 겹침 |
| 내 캘린더 | `/calendar` | 모든 공대 일정, 공대 간 겹침 표시 |
| 공대 일정 | `/parties/:partyId/schedules` | 월·주·일·목록, `?v=month&d=YYYY-MM-DD` |
| 일정 등록·수정 | `/parties/:partyId/schedules/new`, `/:scheduleId/edit` | 반복 설정은 등록 때만 |
| 일정 상세 | `/parties/:partyId/schedules/:scheduleId` | 참석·로스터·변경 이력 한 화면 (별도 `/roster`, `/attendance` 경로는 두지 않음) |
