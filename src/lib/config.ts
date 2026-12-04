// 서비스 이름은 환경 변수 한 곳에서 바꿉니다.
export const APP_NAME = import.meta.env.VITE_APP_NAME || 'Eorzea Raid Manager'

/** 개인정보 보호책임자·운영자 표기. 약관 페이지에 그대로 나옵니다. */
export const OPERATOR_NAME = import.meta.env.VITE_OPERATOR_NAME || '원병선'
/** 문의 이메일. 환경 변수로 바꿀 수 있습니다. */
export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'ybs8624@naver.com'
/** 인게임 문의처 (캐릭터@서버) */
export const CONTACT_INGAME = import.meta.env.VITE_CONTACT_INGAME || '서늬@톤베리'
/** 카카오 로그인 버튼 표시. Supabase와 카카오 개발자 설정을 마친 배포에서만 'true'로 둡니다. */
export const ENABLE_KAKAO_LOGIN = import.meta.env.VITE_ENABLE_KAKAO_LOGIN === 'true'
/** 디스코드 개인 알림(DM) 설정 화면 표시. 봇과 Edge Function 시크릿을 마친 배포에서만 'true'로 둡니다. */
export const ENABLE_DISCORD_DM = import.meta.env.VITE_ENABLE_DISCORD_DM === 'true'
/** 봇이 들어 있는 디스코드 서버 초대 주소. 개인 알림을 받으려면 이 서버에 들어와 있어야 합니다. (선택) */
export const DISCORD_SERVER_INVITE = import.meta.env.VITE_DISCORD_SERVER_INVITE || ''
/** 약관·방침 시행일. 내용을 바꿀 때 함께 고칩니다. */
export const LEGAL_EFFECTIVE_DATE = '2026년 12월 3일'
