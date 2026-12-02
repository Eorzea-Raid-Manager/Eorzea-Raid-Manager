import { supabase } from '@/lib/supabase'

/** 인증을 마친 계정이 없으면 true (가입 가능) */
export async function checkEmailAvailable(email: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('email_available', { p_email: email })
  if (error) throw error
  return data === true
}
