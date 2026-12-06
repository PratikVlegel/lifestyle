-- Privé appfeedback: alleen de afzender en beheerders kunnen een melding lezen.
begin;

create table if not exists public.app_feedback (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('vraag', 'bug', 'idee')),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  page text not null default '' check (char_length(page) <= 120),
  status text not null default 'ontvangen' check (status in ('ontvangen', 'in_behandeling', 'afgehandeld')),
  admin_reply text check (admin_reply is null or char_length(admin_reply) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_feedback_owner_time on public.app_feedback (user_id, created_at desc);
create index if not exists app_feedback_status_time on public.app_feedback (status, created_at desc);

alter table public.app_feedback enable row level security;
drop policy if exists "feedback afzender leest" on public.app_feedback;
create policy "feedback afzender leest" on public.app_feedback for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "feedback beheerder leest" on public.app_feedback;
create policy "feedback beheerder leest" on public.app_feedback for select to authenticated
  using (public.is_admin());
drop policy if exists "feedback beheerder werkt bij" on public.app_feedback;
create policy "feedback beheerder werkt bij" on public.app_feedback for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.app_feedback from public, anon, authenticated;
grant select on public.app_feedback to authenticated;
grant update (status, admin_reply, updated_at) on public.app_feedback to authenticated;

-- Client-ID maakt een herhaalde verzending na netwerkuitval veilig en idempotent.
create or replace function public.submit_app_feedback(p_id uuid, p_kind text, p_message text, p_page text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  if auth.uid() is null or not public.is_member() then raise exception 'alleen leden kunnen feedback sturen'; end if;
  if p_id is null or p_kind not in ('vraag','bug','idee')
     or char_length(btrim(coalesce(p_message, ''))) not between 1 and 2000
     or char_length(coalesce(p_page, '')) > 120 then raise exception 'ongeldige feedback'; end if;
  if exists (select 1 from public.app_feedback where id = p_id and user_id = auth.uid()) then return p_id; end if;
  select count(*) into v_count from public.app_feedback
    where user_id = auth.uid() and created_at > now() - interval '1 hour';
  if v_count >= 10 then raise exception 'maximaal 10 meldingen per uur'; end if;
  insert into public.app_feedback (id, user_id, kind, message, page)
    values (p_id, auth.uid(), p_kind, btrim(p_message), coalesce(p_page, ''));
  return p_id;
end $$;

revoke all on function public.submit_app_feedback(uuid, text, text, text) from public, anon;
grant execute on function public.submit_app_feedback(uuid, text, text, text) to authenticated;

commit;
