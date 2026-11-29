-- Optional: shared team workspace (tasks, budgets, initiatives, assumptions, activity log).
-- Run in Supabase SQL editor, then set VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
create table if not exists growth_workspace (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table growth_workspace enable row level security;
-- Demo policy: anyone with the anon key can read/write. Replace with auth-based policies for real use.
create policy "demo read"  on growth_workspace for select using (true);
create policy "demo write" on growth_workspace for insert with check (true);
create policy "demo update" on growth_workspace for update using (true);
