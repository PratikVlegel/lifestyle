-- Opvolging van de Supabase security/performance advisors (17/12/2026).
-- Verandert geen gedrag voor leden: zij gebruiken de rol `authenticated` (ook anonieme accounts).

-- 1. Anonieme bezoekers (rol anon) hoeven deze SECURITY DEFINER-functies niet via /rest/v1/rpc aan te roepen.
revoke execute on function public.is_admin() from anon, public;
revoke execute on function public.is_member() from anon, public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_member() to authenticated;
-- rls_auto_enable is een event trigger; niemand hoeft die als RPC te kunnen starten.
revoke execute on function public.rls_auto_enable() from anon, authenticated, public;

-- 2. Vaste search_path voor de triggerfuncties.
alter function public.foods_touch() set search_path = public, pg_temp;
alter function public.shared_preps_touch() set search_path = public, pg_temp;

-- 3. Indexen op foreign keys (verwijderen van een account blijft snel).
create index if not exists foods_created_by_idx on public.foods (created_by);
create index if not exists members_code_idx on public.members (code);
create index if not exists prep_reviews_created_by_idx on public.prep_reviews (created_by);
create index if not exists shared_exercise_reviews_created_by_idx on public.shared_exercise_reviews (created_by);
create index if not exists shared_exercises_created_by_idx on public.shared_exercises (created_by);
create index if not exists shared_preps_created_by_idx on public.shared_preps (created_by);
create index if not exists shared_training_plan_reviews_created_by_idx on public.shared_training_plan_reviews (created_by);
create index if not exists shared_training_plans_created_by_idx on public.shared_training_plans (created_by);
