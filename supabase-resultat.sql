-- SHL-Tippet: resultat och lås sparas i Supabase (tabellen matches); spelschemat ligger i schedule.json på GitHub.
-- Kör hela filen en gång i Supabase -> SQL Editor. Ofarlig: raderar ingenting.

-- 1) Tips får sparas för matcher som inte (än) har en rad i matches
do $$
declare r record;
begin
  if to_regclass('public.matches') is not null then
    for r in select conname from pg_constraint
             where conrelid = 'public.predictions'::regclass and contype = 'f'
               and confrelid = 'public.matches'::regclass loop
      execute format('alter table public.predictions drop constraint %I', r.conname);
    end loop;
  end if;
end $$;

-- 2) Starttid för matcher du lägger till själv i Admin
alter table public.matches add column if not exists match_time text;
