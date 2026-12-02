import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types/db'

export const profileKey = (uid: string) => ['profile', uid] as const

export function useProfile(userId: string) {
  return useQuery({
    queryKey: profileKey(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, nickname, avatar_path, character_name, home_world, data_center, main_job, intro')
        .eq('id', userId)
        .single<Profile>()
      if (error) throw error
      return data
    },
  })
}

export type ProfileUpdate = Pick<Profile, 'nickname' | 'character_name' | 'home_world' | 'data_center' | 'main_job' | 'intro'>

export function useUpdateProfile(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: ProfileUpdate) => {
      const { error } = await supabase.from('profiles').update(v).eq('id', userId)
      if (error) throw error
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: profileKey(userId) })
      await qc.invalidateQueries({ queryKey: ['party'] }) // 공대원 목록의 닉네임도 갱신
    },
  })
}

const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const AVATAR_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

/** 프로필 이미지를 본인 폴더(avatars/<user_id>/)에 올리고 경로를 저장합니다. */
export function useUploadAvatar(userId: string, currentPath: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (file: File) => {
      const ext = AVATAR_TYPES[file.type]
      if (!ext) throw new Error('PNG, JPG, WEBP 이미지만 올릴 수 있어요.')
      if (file.size > MAX_AVATAR_BYTES) throw new Error('이미지는 2MB 이하만 올릴 수 있어요.')
      const path = `${userId}/${Date.now()}.${ext}`
      const up = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type, cacheControl: '3600' })
      if (up.error) throw up.error
      const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId)
      if (error) throw error
      if (currentPath) await supabase.storage.from('avatars').remove([currentPath]) // 이전 이미지는 정리(실패해도 무시)
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: profileKey(userId) })
      await qc.invalidateQueries({ queryKey: ['party'] })
    },
  })
}
