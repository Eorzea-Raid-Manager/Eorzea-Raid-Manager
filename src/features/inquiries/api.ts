import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { AdminInquiryRow, InquiryDetail, InquiryListItem, InquiryStatus, InquiryType } from '@/types/db'
import { currentContext, extOf } from './files'

const BUCKET = 'inquiries'
const keys = { mine: ['inquiries'] as const, one: (id: string) => ['inquiries', id] as const, admin: ['admin', 'inquiries'] as const }

export function useMyInquiries() {
  return useQuery({
    queryKey: keys.mine,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_my_inquiries')
      if (error) throw error
      return data as InquiryListItem[]
    },
  })
}

export function useMyInquiry(id: string | undefined) {
  return useQuery({
    queryKey: keys.one(id ?? ''),
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_inquiry', { p_id: id })
      if (error) throw error
      return data as InquiryDetail
    },
  })
}

export type NewInquiry = { type: InquiryType; title: string; body: string; files: File[]; withContext: boolean }

/** 파일을 내 폴더에 먼저 올리고, 문의를 만듭니다. 중간에 실패하면 올린 파일을 지웁니다. */
export function useCreateInquiry(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: NewInquiry) => {
      const uploaded: Array<{ path: string; name: string; mime: string; size: number }> = []
      const cleanup = () => supabase.storage.from(BUCKET).remove(uploaded.map((u) => u.path)).catch(() => undefined)
      try {
        for (const f of v.files) {
          const path = `${userId}/${crypto.randomUUID()}.${extOf(f.type)}`
          const up = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type, cacheControl: '3600' })
          if (up.error) throw up.error
          uploaded.push({ path, name: f.name, mime: f.type, size: f.size })
        }
        const { data, error } = await supabase.rpc('create_inquiry', {
          p_type: v.type, p_title: v.title, p_body: v.body, p_context: v.withContext ? currentContext() : {}, p_files: uploaded,
        })
        if (error) throw error
        return data as string
      } catch (e) {
        await cleanup()
        throw e
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.mine }),
  })
}

export function useAddInquiryMessage(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase.rpc('add_inquiry_message', { p_id: id, p_body: body })
      if (error) throw error
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: keys.one(id) }), qc.invalidateQueries({ queryKey: keys.mine })]),
  })
}

/** 비공개 첨부 이미지를 잠깐 열 수 있는 주소. (10분 뒤 만료) */
export function useSignedUrl(path: string) {
  return useQuery({
    queryKey: ['inquiry-file', path],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600)
      if (error) throw error
      return data.signedUrl
    },
  })
}

// ── 운영자 ──
export const ADMIN_INQUIRY_PAGE = 50

export function useAdminInquiries(status: InquiryStatus | null) {
  return useQuery({
    queryKey: [...keys.admin, 'list', status],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_list_inquiries', { p_status: status, p_limit: ADMIN_INQUIRY_PAGE, p_offset: 0 })
      if (error) throw error
      const rows = data as AdminInquiryRow[]
      return { rows, total: Number(rows[0]?.total_count ?? 0) }
    },
  })
}

export function useOpenInquiryCount(enabled: boolean) {
  return useQuery({
    queryKey: [...keys.admin, 'open-count'],
    enabled,
    refetchInterval: 120_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_list_inquiries', { p_status: 'OPEN', p_limit: 1, p_offset: 0 })
      if (error) throw error
      return Number((data as AdminInquiryRow[])[0]?.total_count ?? 0)
    },
  })
}

export function useAdminInquiry(id: string | null) {
  return useQuery({
    queryKey: [...keys.admin, 'one', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_get_inquiry', { p_id: id })
      if (error) throw error
      return data as InquiryDetail
    },
  })
}

export function useReplyInquiry(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { body: string; status: InquiryStatus }) => {
      const { error } = v.body.trim()
        ? await supabase.rpc('admin_reply_inquiry', { p_id: id, p_body: v.body, p_status: v.status })
        : await supabase.rpc('admin_set_inquiry_status', { p_id: id, p_status: v.status })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.admin }),
  })
}

export function useCleanupCount(enabled: boolean) {
  return useQuery({
    queryKey: [...keys.admin, 'cleanup'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_count_storage_cleanup')
      if (error) throw error
      return data as number
    },
  })
}

/** 지워진 문의의 첨부 파일을 저장소에서 실제로 지웁니다. 지운 경로만 대기열에서 뺍니다. */
export function useRunCleanup() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      let removed = 0
      for (let round = 0; round < 10; round++) {
        const list = await supabase.rpc('admin_list_storage_cleanup')
        if (list.error) throw list.error
        const paths = (list.data as Array<{ path: string }>).map((r) => r.path)
        if (paths.length === 0) break
        const rm = await supabase.storage.from(BUCKET).remove(paths)
        if (rm.error) throw rm.error
        const clear = await supabase.rpc('admin_clear_storage_cleanup', { p_paths: paths })
        if (clear.error) throw clear.error
        removed += paths.length
      }
      return removed
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [...keys.admin, 'cleanup'] }),
  })
}
