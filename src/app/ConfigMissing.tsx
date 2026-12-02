/** .env.local 에 Supabase 값이 없을 때 빈 화면 대신 설정 방법을 안내합니다. */
export function ConfigMissing() {
  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 px-5">
      <h1 className="text-2xl font-bold">Supabase 연결 설정이 필요해요</h1>
      <p className="text-sm leading-relaxed text-muted">
        프로젝트 폴더에 <code className="text-ink">.env.local</code> 파일을 만들고 아래 두 값을 넣은 뒤 개발 서버를 다시 시작해 주세요.
        값은 Supabase 대시보드의 Project Settings → API 에서 확인할 수 있어요.
      </p>
      <pre className="overflow-x-auto border border-elevated bg-surface p-4 text-sm">{`VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...`}</pre>
      <p className="text-xs text-muted">service_role 키는 절대 여기에 넣지 마세요. 브라우저에 노출되면 안 되는 키예요.</p>
    </div>
  )
}
