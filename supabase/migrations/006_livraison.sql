-- Pi-Shop V3 · Module 6 : livraison.
-- À exécuter dans Supabase > SQL Editor après 005. Sans danger si relancé.
-- Contenu : position du livreur en temps réel (visible uniquement du client concerné et de l'administrateur, pendant la livraison),
--           effacement automatique de la position, part du livreur sur les frais de livraison.

/* ===== 1. Position du livreur : une seule ligne par livreur, mise à jour pendant la livraison ===== */
create table if not exists public.positions_livreurs (
  livreur_id uuid primary key references public.profils on delete cascade,
  lat double precision not null check (lat between -90 and 90), lng double precision not null check (lng between -180 and 180),
  precision_m integer check (precision_m is null or precision_m >= 0), maj_le timestamptz not null default now());
alter table public.positions_livreurs enable row level security;

-- Vrai si le livreur connecté a au moins une commande en cours de livraison.
create or replace function public.livreur_en_livraison() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.commandes where livreur_id = auth.uid() and statut = 'livraison') $$;

drop policy if exists pos_sel on public.positions_livreurs;
drop policy if exists pos_ins on public.positions_livreurs;
drop policy if exists pos_upd on public.positions_livreurs;
drop policy if exists pos_del on public.positions_livreurs;
-- Lecture : le livreur, l'administrateur, et le client dont la commande est en cours de livraison par ce livreur.
create policy pos_sel on public.positions_livreurs for select using (
  livreur_id = auth.uid() or public.est_admin()
  or exists (select 1 from public.commandes c where c.livreur_id = positions_livreurs.livreur_id and c.client_id = auth.uid() and c.statut = 'livraison'));
-- Écriture : seulement pour sa propre position, et seulement pendant une livraison.
create policy pos_ins on public.positions_livreurs for insert with check (livreur_id = auth.uid() and public.livreur_en_livraison());
create policy pos_upd on public.positions_livreurs for update using (livreur_id = auth.uid()) with check (livreur_id = auth.uid() and public.livreur_en_livraison());
create policy pos_del on public.positions_livreurs for delete using (livreur_id = auth.uid() or public.est_admin());

-- La position est effacée dès que le livreur n'a plus aucune livraison en cours.
create or replace function public.purge_position_livreur() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.statut = 'livraison' and new.statut <> 'livraison' and new.livreur_id is not null
     and not exists (select 1 from public.commandes where livreur_id = new.livreur_id and statut = 'livraison') then
    delete from public.positions_livreurs where livreur_id = new.livreur_id;
  end if;
  return null;
end $$;
drop trigger if exists commandes_purge_position on public.commandes;
create trigger commandes_purge_position after update of statut on public.commandes for each row execute function public.purge_position_livreur();

-- Diffusion en temps réel (Realtime) de la table des positions.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'positions_livreurs') then
    alter publication supabase_realtime add table public.positions_livreurs;
  end if;
end $$;

/* ===== 2. Part du livreur sur les frais de livraison (modifiable par l'administrateur) ===== */
alter table public.parametres drop constraint if exists parametres_check;
alter table public.parametres drop constraint if exists parametres_valeur_check;
alter table public.parametres add constraint parametres_valeur_check check (case
  when cle = 'commission' then valeur ~ '^[0-9]+(\.[0-9]+)?$' and valeur::numeric between 0 and 50
  when cle = 'part_livreur' then valeur ~ '^[0-9]+(\.[0-9]+)?$' and valeur::numeric between 0 and 100
  else true end);
insert into public.parametres (cle, valeur) values ('part_livreur', '100') on conflict (cle) do nothing;

revoke execute on function public.purge_position_livreur() from public, anon, authenticated;
revoke execute on function public.livreur_en_livraison() from public, anon;
grant execute on function public.livreur_en_livraison() to authenticated;
