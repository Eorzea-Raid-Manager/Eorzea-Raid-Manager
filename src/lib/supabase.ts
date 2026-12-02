import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** .env.local 에 값이 없으면 앱이 설정 안내 화면을 보여줍니다. */
export const isSupabaseConfigured = Boolean(url && anonKey)

// anon key는 공개되어도 안전합니다. 접근 제어는 DB의 RLS가 담당합니다.
export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'not-configured')
