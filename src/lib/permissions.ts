import type { FeatureKey, PartyRole } from '@/types/db'

export type PermissionMap = Partial<Record<FeatureKey, boolean>>

/**
 * 화면에서 버튼을 보이거나 숨기기 위한 용도입니다.
 * 실제 접근 제어는 서버의 RLS·RPC가 하며, 여기 결과를 서버가 신뢰하지 않습니다.
 */
export function can(role: PartyRole | null | undefined, perms: PermissionMap | undefined, feature: FeatureKey) {
  if (role === 'OWNER') return true
  if (role === 'SUB_LEADER') return perms?.[feature] === true
  return false
}
