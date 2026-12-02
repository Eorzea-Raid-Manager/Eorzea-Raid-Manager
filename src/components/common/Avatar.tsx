import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

export function avatarUrl(path: string | null | undefined) {
  return path ? supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl : null
}

export function Avatar({ name, path, size = 36, className }: { name: string; path?: string | null; size?: number; className?: string }) {
  const url = avatarUrl(path)
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) }
  if (url) return <img src={url} alt="" style={style} className={cn('shrink-0 rounded-md object-cover', className)} />
  return (
    <span aria-hidden="true" style={style}
      className={cn('flex shrink-0 items-center justify-center rounded-md bg-elevated font-bold text-gold', className)}>
      {name.slice(0, 1)}
    </span>
  )
}
