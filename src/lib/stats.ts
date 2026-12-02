/** 비율(0~1)을 "87%" 형태로. 대상이 없으면 "-" */
export function formatRate(rate: number | null | undefined) {
  return rate == null ? '-' : `${Math.round(rate * 100)}%`
}

/** 공대 전체 평균 참석률: 참석한 횟수 ÷ 대상 횟수 */
export function overallRate(attended: number, expected: number) {
  return expected === 0 ? null : attended / expected
}

/** 트라이 기록에서 같은 레이드의 평균 몇 번째에 클리어했는지 등을 보여주기 위한 요약 */
export function attemptSummary(attempts: Array<{ result: 'WIPE' | 'CLEAR' }>) {
  const clear = attempts.findIndex((a) => a.result === 'CLEAR')
  return { total: attempts.length, wipes: attempts.filter((a) => a.result === 'WIPE').length, clearedAt: clear === -1 ? null : clear + 1 }
}
