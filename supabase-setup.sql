-- ====== 居家庫存：雲端資料表 ======
-- 在 Supabase 的 SQL Editor 貼上這整份，按 Run 執行一次就好（重複執行會出現「已經存在」的錯誤，不用理會）。

-- 1. 資料表：每個帳號一列，data 欄位存整份庫存
create table if not exists public.inventories (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2. 開啟權限規則：沒有規則允許的，一律不能讀寫
alter table public.inventories enable row level security;

-- 3. 規則：登入的人只能讀、新增、修改「自己的」那一列
create policy "只能讀自己的庫存" on public.inventories
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "只能新增自己的庫存" on public.inventories
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "只能修改自己的庫存" on public.inventories
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on public.inventories to authenticated;

-- 4. 開啟即時通知：一台裝置改了，其他裝置馬上收到
alter publication supabase_realtime add table public.inventories;
