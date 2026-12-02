# 02. 데이터베이스 설계

지시서의 테이블 목록을 기준으로 하고, 빠진 부분은 "추가"로 표시했습니다. 모든 시간은 `timestamptz`로 저장합니다.

## 공통 규칙
- 기본키는 `uuid` (`gen_random_uuid()`), 생성·수정 시각(`created_at`, `updated_at`)을 모든 테이블에 둔다.
- 공대에 속한 데이터는 모두 `party_id`를 가진다. 공대별 데이터는 서로 격리한다.
- 사용자와 공대의 관계는 `party_members`로만 관리한다.
- 변경 이력이 필요한 곳(일정 변경, 참석 상태 변경, 역할 위임, 권한 변경 등)은 `audit_logs`에 기록한다. 참석 상태는 `schedule_attendance_history`에 별도로 남긴다(조회가 잦아 전용 테이블로 분리).

## 테이블

### 계정·공대
| 테이블 | 주요 컬럼 | 비고 |
|---|---|---|
| `profiles` | `id`(= auth.users.id), `nickname`, `avatar_url`, `character_name`, `home_world`, `data_center`, `main_job`, `intro` | 개인 프로필 |
| `parties` | `id`, `name`, `intro`, `type`(EXTREME/SAVAGE/ULTIMATE/UNREAL/OTHER = 극만신/영식/절/환상/기타), `max_members`, `recruit_status`(OPEN/CLOSED), `is_public`, `discord_invite_url`, `recruiting_jobs`(text[]), `active_slots`(text[]), `regular_schedule_note`, `created_by`, `archived_at` | 공대. **공대장은 `party_members`의 OWNER 행이 기준**(owner_id 컬럼 없음, 공대당 1명을 부분 유니크 인덱스로 강제). 삭제 대신 `archived_at`으로 보관 |
| `party_members` | `id`, `party_id`, `user_id`(→profiles), `role`(OWNER/SUB_LEADER/MEMBER), `main_job`, `sub_job`, `joined_at` | 한 사용자가 여러 공대 소속 가능. (party_id, user_id) 유니크. 탈퇴·추방은 행 삭제 + `audit_logs` 기록. 정원 초과·공대장 직접 삭제는 트리거가 차단 |
| `party_invites` | `id`, `party_id`, `token`(서버가 무작위 생성한 32자리), `created_by`, `expires_at`, `max_uses`, `used_count`, `revoked_at` | 초대 링크. 신청이 만들어질 때 `used_count` 증가 |
| `party_join_requests` (추가) | `id`, `party_id`, `user_id`, `invite_id`, `status`(PENDING/APPROVED/REJECTED/CANCELLED), `message`, `decided_by`, `decided_at` | 가입 신청·승인. 공대·사용자당 대기 신청은 1건(부분 유니크 인덱스) |

### 일정·참석
| 테이블 | 주요 컬럼 | 비고 |
|---|---|---|
| `schedule_recurrences` | `id`, `party_id`, `rule`(WEEKLY/BIWEEKLY/WEEKDAYS), `weekdays`(int[]), `start_at`, `until_date`, `title`, `duration_min` | 반복 규칙 (원본) |
| `schedules` | `id`, `party_id`, `recurrence_id`(null 가능), `original_start_at`, `title`, `content_type`, `start_at`, `end_at`, `goal`, `description`, `reference_url`, `is_cancelled`, `created_by` | 개별 일정. 반복에서 나온 일정은 `recurrence_id`로 연결하고, 수정된 예외는 개별 행으로 분리 |
| `schedule_attendance` | `schedule_id`, `user_id`, `status`(AVAILABLE/PARTIAL/UNAVAILABLE/PENDING), `expected_arrival_at`, `expected_leave_at`, `reason`, `responded_at` | (schedule_id, user_id) 유니크. 기본값 PENDING |

### 로스터·레이드
| 테이블 | 주요 컬럼 | 비고 |
|---|---|---|
| `jobs` (추가) | `code`(예: `PLD`), `name_ko`, `role`(TANK/HEALER/MELEE/PHYSICAL_RANGED/MAGICAL_RANGED), `icon_url`, `synced_at` | XIVAPI에서 받아 캐시. 소스 코드에 직업 목록을 두지 않음 |
| `roster_positions` | `code`(MT/ST/H1/H2/D1/D2/D3/D4), `role`, `sort_order` | 8인 기본 포지션. 시드 데이터로 고정 |
| `roster_assignments` | `schedule_id`, `position_code`, `member_user_id`(null 가능), `job_code`, `is_substitute`, `updated_by` | 일정별 로스터. (schedule_id, position_code) 유니크 |
| `raid_progress` | `party_id`, `content_type`, `raid_name`, `floor`, `current_progress`, `target_progress`, `status`(NOT_STARTED/PROGRESS/CLEAR), `cleared_at`, `video_url`, `material_url` | 콘텐츠별 진행 |
| `raid_attempts` | `raid_progress_id`, `schedule_id`(null 가능), `attempt_no`, `result`(WIPE/CLEAR 등), `progress_note`, `attempted_at` | 트라이 기록 |

### 공지·알림·연동·로그
| 테이블 | 주요 컬럼 | 비고 |
|---|---|---|
| `announcements` | `party_id`, `title`, `body`, `is_pinned`, `created_by` | 공지 |
| `discord_integrations` | `party_id`, `webhook_url_encrypted`, `enabled`, `notify_types`(text[]), `is_mention_enabled`, `retry_count` | URL은 Edge Function에서만 읽고 프론트에는 내려주지 않음. 프론트 응답에는 마스킹된 값만 |
| `notifications` | `user_id`, `party_id`, `type`, `payload`(jsonb), `read_at` | 사용자별 알림 센터 |
| `notification_deliveries` (추가) | `discord_integration_id`, `notification_id`, `status`, `error_message`, `attempt_count`, `next_retry_at` | 전송 실패 기록과 재시도 |
| `party_permissions` (추가) | `party_id`, `feature_key`(SCHEDULE_EDIT, ROSTER_EDIT, RAID_EDIT, ANNOUNCE, MEMBER_MANAGE, ATTENDANCE_MANAGE, DISCORD_NOTIFY), `granted`(bool), `updated_by` | 공대장이 SUB_LEADER에게 허용할 기능을 on/off로 저장. 기본값은 SCHEDULE_EDIT, ROSTER_EDIT, ATTENDANCE_MANAGE, MEMBER_MANAGE = on, 나머지 off |
| `schedule_attendance_history` (추가) | `schedule_id`, `user_id`, `from_status`, `to_status`, `changed_by`, `changed_at` | 참석 상태 변경 이력 |
| `time_slots` (추가) | `code`(WEEKDAY_EVENING/WEEKDAY_LATE/WEEKEND_DAY/WEEKEND_EVENING), `label_ko`, `start_hour`, `end_hour` | 공개 검색용 시간대 참조 (KST) |
| `party_templates` (추가) | `party_id`, `name`, `roster_snapshot`(jsonb), `schedule_snapshot`(jsonb), `created_by` | 자주 쓰는 편성을 저장해 다음 일정에 복사 |
| `attendance_reminders` (추가) | `schedule_id`, `remind_at`, `target`(PENDING_ONLY/ALL), `sent_at` | 시작 전 알림과 미응답자 독촉 예약 |
| `audit_logs` | `party_id`, `actor_id`, `action`, `target_type`, `target_id`, `before`(jsonb), `after`(jsonb), `created_at` | 일정·참석·권한 변경 이력 |
| `platform_reports` (추가) | `reporter_id`, `target_type`, `target_id`, `reason`, `status` | 지시서의 "신고 관리"용. 플랫폼 관리자 화면에서 사용 |

## 권한(RLS) 설계 요약
- **기본 원칙**: 모든 테이블 RLS 활성화. 기본 거부 후 필요한 규칙만 허용.
- **소속 확인 함수**: `is_party_member(party_id)`, `party_role(party_id)` 를 `security definer` 함수로 만들어 정책에서 재사용.
- **역할별 쓰기 권한**
  - OWNER: 공대 설정, 공대 삭제, 역할 위임, 모든 항목 관리
  - SUB_LEADER: 공대장이 허용한 기능만. 기본값은 공대원·일정·참석·로스터·기록 관리
  - MEMBER: 본인 참석 응답, 본인 캐릭터 정보, 조회
  - PLATFORM_ADMIN: 별도 `platform_admins` 테이블로 판단(프로필 컬럼으로 두면 본인 권한 상승 위험). 클라이언트에서는 읽기·쓰기 모두 불가, 서버 함수만 확인. 공대 데이터는 조회만 허용
- **SUB_LEADER의 "허용된 기능"**: `party_permissions`에 기능별 허용 여부를 저장하고, 정책에서 `has_party_permission(party_id, feature_key)` 함수로 확인한다. 공대장만 변경할 수 있다.
- **민감 정보**: `discord_integrations.webhook_url_encrypted`는 어떤 역할의 `select`에도 노출하지 않는다. 읽기는 service role Edge Function만 가능.

## 인덱스 (제안)
- `party_members (user_id, party_id)`, `schedules (party_id, start_at)`, `schedule_attendance (schedule_id)`
- `notifications (user_id, read_at)`, `audit_logs (party_id, created_at desc)`, `schedule_attendance_history (schedule_id, changed_at)`

## Phase 1 구현 현황 (`supabase/migrations/`)
| 파일 | 내용 |
|---|---|
| `…0001_enums.sql` | 열거형, `private` 스키마(API로 노출되지 않는 내부 함수 전용) |
| `…0002_core_tables.sql` | profiles, platform_admins, jobs, time_slots, parties, party_members, party_permissions, party_invites, party_join_requests, audit_logs + 트리거(프로필 자동 생성, 정원 검사, 공대장 삭제 방지, 직업·시간대 코드 검증) |
| `…0003_private_helpers.sql` | `is_party_member`, `party_role_of`, `has_party_permission` 등 RLS용 보안 함수 |
| `…0004_rls_policies.sql` | 전 테이블 RLS. 기본 전부 거부 후 필요한 것만 허용, 컬럼 단위 UPDATE 권한 |
| `…0005_party_rpc.sql` | 공대 생성·보관, 초대, 가입 신청·승인, 추방, 탈퇴, 역할 변경, 공대장 위임, 부공대장 권한 설정 |
| `…0006_reference_data.sql` | 직업 21종, 활동 시간대 4종 |
| `…0007_storage_avatars.sql` | 프로필 이미지 버킷(2MB, png/jpg/webp, 본인 폴더만 쓰기) |

설계 메모
- 클라이언트는 `party_members`, `party_permissions`, `party_invites`, `party_join_requests`, `audit_logs`에 **직접 쓰지 못합니다.** 변경은 모두 RPC(`security definer`)가 `auth.uid()` 기준으로 권한을 검사한 뒤 처리하고 `audit_logs`에 남깁니다.
- 직접 수정이 허용된 컬럼: 본인 `profiles`의 프로필 항목, 공대장의 `parties` 설정 항목, 본인 `party_members.main_job/sub_job`.
- 공개 공대 검색은 `parties`를 직접 열지 않고 Phase 3에서 필요한 컬럼만 돌려주는 RPC로 제공합니다. (디스코드 링크·공대원 정보 보호)
- 공대 보관(`archived_at`) 후에는 설정 수정, 초대 생성, 신규 가입이 서버에서 막힙니다.

## Phase 2 구현 현황
| 파일 | 내용 |
|---|---|
| `…0008_schedules.sql` | `schedule_recurrences`, `schedules`, `schedule_attendance`, `schedule_attendance_history`, `schedule_history` + 일정·반복·참석 RPC |
| `…0009_roster.sql` | `roster_positions`(8자리 시드), `roster_assignments`, `party_templates` + 로스터·템플릿·일정 복사 RPC |

설계 메모 (위 초기 설계와 달라진 점)
- **반복 규칙**은 `WEEKLY`/`BIWEEKLY` 두 가지이고, "요일별"은 `weekdays`(ISO 1~7) 다중 선택으로 표현합니다. 요일·시각은 Asia/Seoul 기준으로 계산합니다.
- 반복 일정은 **회차마다 `schedules` 행을 미리 만들어 둡니다**(처음 12주, 종료일이 있으면 그날까지, 최대 180일·200회). 한 회차만 고치면 그 행만 바뀌어 예외 분리가 따로 필요 없습니다. `extend_recurrence`로 12주씩 더 만들 수 있고, 삭제한 회차는 되살아나지 않습니다.
- 반복 "이후 전체 수정"은 **날짜는 유지하고 제목·내용·시각·길이만** 바꿉니다.
- `schedule_attendance`에 **행이 없으면 미응답(PENDING)** 입니다. 본인 응답은 마감 후·취소·종료된 일정에 막히고, 관리자(`ATTENDANCE_MANAGE`)는 마감 후에도 대신 지정할 수 있습니다. 상태가 바뀔 때만 `schedule_attendance_history`에 남습니다.
- 일정 변경 이력용 `schedule_history`를 추가했습니다(공대원 모두 열람). 일정 삭제·반복 변경은 `audit_logs`에도 남습니다.
- 로스터: 한 일정에서 한 사람은 한 자리에만. 공대원이 아닌 **외부 대타는 이름으로만** 기록(`substitute_name`). 템플릿은 로스터만 저장하며(공대당 20개), 적용 시 탈퇴한 공대원은 자리에서 빠지고 직업만 남습니다.
- 대타 후보 제안은 서버가 아니라 화면(`src/lib/schedule.ts`)에서 계산합니다: 같은 역할 직업 보유자 중 불참자·배치된 사람 제외, 참석 응답 → 주직업 일치 순.
- 일정·참석·로스터 테이블에도 클라이언트 직접 쓰기는 모두 막혀 있고, 내부 함수(`private.*`)는 클라이언트가 직접 호출할 수 없습니다.
