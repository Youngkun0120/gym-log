/* gym-log Supabase 설정
 * 이 값들은 공개돼도 안전합니다(anon 키는 설계상 공개용, 데이터는 RLS로 보호).
 * service_role 키는 절대 여기에 넣지 마세요.
 * Supabase 대시보드 > 프로젝트 > Settings > API 에서 복사.
 */
window.GYMLOG_CONFIG = {
  // gym-log 전용 프로젝트 (ref: nycijwlckqtiurdmgnxv) — pass-healthcare와 별개
  SUPABASE_URL: "https://nycijwlckqtiurdmgnxv.supabase.co",
  // anon(publishable) key — 공개돼도 안전(RLS로 보호)
  SUPABASE_ANON_KEY: "sb_publishable_NxJ0mUoQDEGMc80PLwSB4w_lde5H3g4",
};
