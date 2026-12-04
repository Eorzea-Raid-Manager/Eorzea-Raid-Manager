/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_APP_NAME?: string
  readonly VITE_SENTRY_DSN?: string
  readonly VITE_ENABLE_DISCORD_DM?: string
  readonly VITE_DISCORD_SERVER_INVITE?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
