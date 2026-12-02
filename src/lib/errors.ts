// 서버·인증 오류를 사용자에게 보여줄 한국어 문장으로 바꿉니다.
const MESSAGES: Array<[RegExp, string]> = [
  [/database error saving new user/i, '계정을 만드는 중 서버 오류가 났어요. Supabase에 마이그레이션 SQL이 오류 없이 모두 적용됐는지 확인해 주세요.'],
  [/not authenticated/i, '로그인이 필요해요.'],
  [/owned party limit/i, '만들 수 있는 공대는 최대 10개예요.'],
  [/party is full/i, '공대 정원이 가득 찼어요.'],
  [/invite not found/i, '존재하지 않는 초대 링크예요.'],
  [/invite revoked/i, '폐기된 초대 링크예요.'],
  [/invite expired/i, '만료된 초대 링크예요.'],
  [/invite used up/i, '사용 횟수를 모두 소진한 초대 링크예요.'],
  [/party (is )?archived/i, '보관된 공대예요.'],
  [/recruitment closed/i, '지금은 모집하지 않는 공대예요.'],
  [/already a member/i, '이미 이 공대의 공대원이에요.'],
  [/already decided/i, '이미 처리된 신청이에요.'],
  [/request not found/i, '신청을 찾을 수 없어요.'],
  [/owner must transfer ownership/i, '공대장은 먼저 다른 공대원에게 위임해야 탈퇴할 수 있어요.'],
  [/new owner must be a member/i, '공대원에게만 위임할 수 있어요.'],
  [/cannot remove owner/i, '공대장은 추방할 수 없어요.'],
  [/only owner can remove a sub leader/i, '부공대장은 공대장만 추방할 수 있어요.'],
  [/invalid job code/i, '존재하지 않는 직업이에요.'],
  [/invalid slot code/i, '존재하지 않는 활동 시간대예요.'],
  [/expires_hours/i, '초대 유효 시간은 1~720시간이어야 해요.'],
  [/max_uses/i, '사용 횟수 제한은 1~100 사이여야 해요.'],
  [/attendance closed/i, '참석 응답이 마감된 일정이에요.'],
  [/schedule cancelled/i, '취소된 일정이에요.'],
  [/schedule ended/i, '이미 끝난 일정이에요.'],
  [/invalid time range/i, '종료 시각은 시작 이후여야 하고, 일정은 최대 24시간까지예요.'],
  [/deadline must be before start/i, '참석 마감은 일정 시작보다 앞이어야 해요.'],
  [/invalid partial time/i, '부분 참석의 도착 시각은 퇴장 시각보다 앞이어야 해요.'],
  [/invalid repeat end date/i, '반복 종료일은 시작일 이후 180일 이내여야 해요.'],
  [/too many occurrences/i, '반복 일정이 너무 많아요. 기간을 줄여 주세요.'],
  [/duplicate member/i, '한 사람을 두 자리에 배치할 수 없어요.'],
  [/duplicate position/i, '같은 자리가 두 번 들어 있어요.'],
  [/not a member/i, '공대원이 아닌 사람이에요.'],
  [/party not found/i, '공개된 공대를 찾을 수 없어요. 공개가 해제됐을 수 있어요.'],
  [/too many reports/i, '신고를 너무 많이 보냈어요. 1시간 뒤에 다시 시도해 주세요.'],
  [/cannot report self/i, '자기 자신은 신고할 수 없어요.'],
  [/target not found/i, '신고할 대상을 찾을 수 없어요.'],
  [/detail required/i, '기타 사유는 설명을 적어 주세요.'],
  [/webhook required/i, '웹훅 주소를 입력해 주세요.'],
  [/discord_integrations_webhook_url_check/i, '디스코드 웹훅 주소 형식이 아니에요.'],
  [/pin limit/i, '고정 공지는 최대 3개까지예요.'],
  [/template limit/i, '편성 템플릿은 공대당 20개까지 만들 수 있어요.'],
  [/party_templates_party_id_name/i, '같은 이름의 템플릿이 이미 있어요.'],
  [/forbidden|permission denied|row-level security/i, '이 작업을 할 권한이 없어요.'],
  [/duplicate key|unique constraint/i, '이미 신청했거나 처리된 요청이에요.'],
  [/invalid login credentials/i, '이메일 또는 비밀번호가 맞지 않아요.'],
  [/email not confirmed/i, '이메일 인증을 먼저 완료해 주세요.'],
  [/user already registered/i, '이미 가입된 이메일이에요.'],
  [/password should be at least/i, '비밀번호가 너무 짧아요.'],
  [/new password should be different/i, '이전과 다른 비밀번호를 입력해 주세요.'],
  [/rate limit|too many requests/i, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'],
  [/failed to fetch|network/i, '네트워크 연결을 확인해 주세요.'],
]

export function toUserMessage(error: unknown): string {
  // 개발 중에는 원래 오류를 콘솔에서 볼 수 있게 합니다.
  if (import.meta.env.DEV) console.error('[app error]', error)
  const raw =
    typeof error === 'string' ? error
    : error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message)
    : ''
  for (const [pattern, message] of MESSAGES) {
    if (pattern.test(raw)) return message
  }
  return '문제가 생겼어요. 잠시 후 다시 시도해 주세요.'
}
