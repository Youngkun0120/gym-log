-- gym-log Supabase 스키마 (v1)
-- 대상: gym-log 전용 프로젝트. pass-healthcare 프로젝트와 절대 공유하지 말 것.
-- 적용 방법: Supabase 대시보드 > SQL Editor 에 붙여넣고 실행.
--            (또는 supabase CLI: supabase db push / supabase migration up)

-- ────────────────────────────────────────────────────────────
-- 1) 테이블
-- ────────────────────────────────────────────────────────────
create table if not exists public.gym_records (
  id       text primary key,                                   -- 클라이언트 생성 id ("g_<ts>_<rand>")
  user_id  uuid not null default auth.uid()
           references auth.users(id) on delete cascade,        -- 소유자
  name     text,
  city     text,
  dist     text,
  inbody   boolean not null default false,
  note     text,
  photos   jsonb   not null default '[]'::jsonb,               -- base64 JPEG 문자열 배열
  created  bigint,                                             -- epoch ms (클라이언트)
  updated  bigint,                                             -- epoch ms (LWW 기준)
  deleted  boolean not null default false                      -- soft delete tombstone
);

-- 동기화 pull 최적화 (내 행을 updated 순으로)
create index if not exists gym_records_user_updated_idx
  on public.gym_records (user_id, updated desc);

-- ────────────────────────────────────────────────────────────
-- 2) RLS: "내 행만" 읽고 쓸 수 있게 강제
--    anon 키가 공개되어도 이 정책이 데이터를 보호한다.
-- ────────────────────────────────────────────────────────────
alter table public.gym_records enable row level security;

drop policy if exists gym_records_own_select on public.gym_records;
drop policy if exists gym_records_own_insert on public.gym_records;
drop policy if exists gym_records_own_update on public.gym_records;
drop policy if exists gym_records_own_delete on public.gym_records;

create policy gym_records_own_select on public.gym_records
  for select using (auth.uid() = user_id);

create policy gym_records_own_insert on public.gym_records
  for insert with check (auth.uid() = user_id);

create policy gym_records_own_update on public.gym_records
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy gym_records_own_delete on public.gym_records
  for delete using (auth.uid() = user_id);
