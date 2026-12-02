-- Phase 4-A: 공대장용 감사 로그 목록 (닉네임 포함, 커서 기반 페이지 이동)
create function public.list_audit_logs(p_party uuid, p_limit integer default 30, p_before bigint default null)
returns table (id bigint, action text, target_type text, target_id text, actor_id uuid, actor_nickname text,
               before jsonb, after jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not private.is_party_owner(p_party) and not private.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select a.id, a.action, a.target_type, a.target_id, a.actor_id, p.nickname, a.before, a.after, a.created_at
    from public.audit_logs a left join public.profiles p on p.id = a.actor_id
   where a.party_id = p_party and (p_before is null or a.id < p_before)
   order by a.id desc
   limit least(greatest(p_limit, 1), 100);
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text) from authenticated;
