-- 문의 첨부 파일 버킷 (Supabase Storage 전용)
-- 비공개 버킷입니다. 파일 경로는 inquiries/<user_id>/<파일명>.
-- 올리기·지우기는 본인 폴더만, 읽기는 본인과 플랫폼 관리자만 가능합니다. (관리자는 만료되는 링크로 엽니다)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('inquiries', 'inquiries', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "inquiries_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'inquiries' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "inquiries_select_own_or_admin" on storage.objects for select to authenticated
  using (bucket_id = 'inquiries' and ((storage.foldername(name))[1] = (select auth.uid())::text or private.is_platform_admin()));
create policy "inquiries_delete_own_or_admin" on storage.objects for delete to authenticated
  using (bucket_id = 'inquiries' and ((storage.foldername(name))[1] = (select auth.uid())::text or private.is_platform_admin()));
