import { useOutletContext } from 'react-router'
import type { PermissionMap } from '@/lib/permissions'
import type { Party, PartyMember, PartyRole } from '@/types/db'

export type PartyContext = {
  party: Party
  members: PartyMember[]
  permissions: PermissionMap
  myRole: PartyRole
  userId: string
}

export function usePartyContext() {
  return useOutletContext<PartyContext>()
}
