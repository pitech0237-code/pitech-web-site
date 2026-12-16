-- Pi-Shop V3 · Module 9 : comptes.
-- À exécuter dans Supabase > SQL Editor après 008. Sans danger si relancé.
-- Contenu : photo de profil (stockage public, un dossier par utilisateur), panier synchronisé entre appareils.

/* ===== 1. Photo de profil ===== */
alter table public.profils add column if not exists photo text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 262144, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 262144, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
drop policy if exists avatars_lecture on storage.objects;
drop policy if exists avatars_envoi on storage.objects;
drop policy if exists avatars_maj on storage.objects;
drop policy if exists avatars_suppression on storage.objects;
create policy avatars_lecture on storage.objects for select using (bucket_id = 'avatars');
create policy avatars_envoi on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_maj on storage.objects for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_suppression on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

/* ===== 2. Panier synchronisé : une ligne par utilisateur, la date est donnée par le serveur ===== */
create table if not exists public.paniers (
  id uuid primary key references public.profils on delete cascade,                    -- identifiant de l'utilisateur
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 100 and pg_column_size(items) <= 100000),
  maj_le timestamptz not null default now());
alter table public.paniers enable row level security;
drop policy if exists paniers_own on public.paniers;
create policy paniers_own on public.paniers for all using (id = auth.uid()) with check (id = auth.uid());

create or replace function public.paniers_horodatage() returns trigger language plpgsql as $$
begin new.maj_le := now(); return new; end $$;
drop trigger if exists paniers_maj on public.paniers;
create trigger paniers_maj before insert or update on public.paniers for each row execute function public.paniers_horodatage();
