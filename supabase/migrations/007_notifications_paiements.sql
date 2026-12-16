-- Pi-Shop V3 · Module 7 : notifications et paiements.
-- À exécuter dans Supabase > SQL Editor après 006. Sans danger si relancé.
-- Contenu : préférences de notification, abonnements push, notifications en temps réel,
--           preuves de paiement (stockage privé), validation / refus des paiements côté base.

/* ===== 1. Préférences et abonnements push ===== */
create table if not exists public.preferences (
  id uuid primary key references public.profils on delete cascade,        -- identifiant de l'utilisateur
  push boolean not null default true, email boolean not null default true, whatsapp boolean not null default false,
  maj_le timestamptz not null default now());
create table if not exists public.push_abonnements (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profils on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null, cree_le timestamptz not null default now());
create index if not exists push_abonnements_user_idx on public.push_abonnements (user_id);

alter table public.preferences enable row level security;
alter table public.push_abonnements enable row level security;
drop policy if exists preferences_own on public.preferences;
drop policy if exists push_own on public.push_abonnements;
create policy preferences_own on public.preferences for all using (id = auth.uid()) with check (id = auth.uid());
create policy push_own on public.push_abonnements for select using (user_id = auth.uid());

-- Un appareil appartient à un seul compte : un nouvel abonnement remplace l'ancien propriétaire.
create or replace function public.enregistrer_push(p_endpoint text, p_p256dh text, p_auth text) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  insert into public.push_abonnements (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
create or replace function public.supprimer_push(p_endpoint text) returns void language sql security definer set search_path = public as $$
  delete from public.push_abonnements where endpoint = p_endpoint and user_id = auth.uid() $$;

/* ===== 2. Notifications en temps réel (Realtime respecte les règles RLS : chacun ne reçoit que les siennes) ===== */
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

/* ===== 3. Preuves de paiement ===== */
alter table public.paiements add column if not exists preuve text;                 -- chemin du fichier dans le bucket privé « preuves »
alter table public.paiements add column if not exists motif_refus text;
alter table public.paiements add column if not exists valide_par uuid references public.profils on delete set null;
alter table public.paiements add column if not exists valide_le timestamptz;

-- Bucket privé : le client dépose dans son dossier, lui et l'administrateur peuvent lire ; ni modification ni suppression (traçabilité).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('preuves', 'preuves', false, 2097152, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'];
drop policy if exists preuves_envoi on storage.objects;
drop policy if exists preuves_lecture on storage.objects;
create policy preuves_envoi on storage.objects for insert to authenticated with check (bucket_id = 'preuves' and (storage.foldername(name))[1] = auth.uid()::text);
create policy preuves_lecture on storage.objects for select to authenticated using (bucket_id = 'preuves' and ((storage.foldername(name))[1] = auth.uid()::text or public.est_admin()));

-- Le client joint la preuve de son acompte (nouvel envoi possible après un refus) ; les administrateurs sont prévenus.
create or replace function public.joindre_preuve(p_paiement uuid, p_chemin text, p_ref_tx text default null, p_payeur text default null) returns void language plpgsql security definer set search_path = public as $$
declare p public.paiements; c public.commandes;
begin
  select * into p from public.paiements where id = p_paiement for update; if not found then raise exception 'Paiement introuvable'; end if;
  select * into c from public.commandes where id = p.commande_id;
  if c.client_id is distinct from auth.uid() then raise exception 'Action non autorisée'; end if;
  if p.type <> 'acompte' or p.statut = 'paye' then raise exception 'Ce paiement n''accepte plus de preuve'; end if;
  if coalesce(p_chemin, '') = '' or split_part(p_chemin, '/', 1) <> auth.uid()::text then raise exception 'Fichier invalide'; end if;
  update public.paiements set preuve = p_chemin, statut = 'attente', motif_refus = null,
         ref_tx = coalesce(nullif(trim(p_ref_tx), ''), ref_tx), payeur = coalesce(nullif(trim(p_payeur), ''), payeur) where id = p.id;
  insert into public.notifications (user_id, titre, texte) select id, 'Preuve de paiement reçue', c.ref from public.profils where role = 'admin' and statut = 'actif';
end $$;

-- Validation ou refus d'un paiement par l'administrateur : statut, commande confirmée, notification du client et journal en une seule opération.
create or replace function public.valider_paiement(p_id uuid, p_ok boolean, p_motif text default null) returns void language plpgsql security definer set search_path = public as $$
declare p public.paiements; c public.commandes;
begin
  if not public.est_admin() then raise exception 'Action non autorisée'; end if;
  select * into p from public.paiements where id = p_id for update; if not found then raise exception 'Paiement introuvable'; end if;
  if p.statut = 'paye' then raise exception 'Paiement déjà validé'; end if;
  select * into c from public.commandes where id = p.commande_id;
  if p_ok then
    update public.paiements set statut = 'paye', motif_refus = null, valide_par = auth.uid(), valide_le = now() where id = p.id;
    if p.type = 'acompte' and c.statut = 'attente' then perform public.maj_statut(c.id, 'confirmee'); end if;
  else
    update public.paiements set statut = 'echec', motif_refus = nullif(trim(p_motif), ''), valide_par = auth.uid(), valide_le = now() where id = p.id;
  end if;
  if c.client_id is not null then
    insert into public.notifications (user_id, titre, texte) values (c.client_id,
      case when p_ok then 'Paiement reçu' else 'Paiement refusé' end,
      c.ref || case when p_ok then ' : paiement validé, reçu disponible.' else ' : ' || coalesce(nullif(trim(p_motif), ''), 'merci d''envoyer une nouvelle preuve.') end);
  end if;
  insert into public.journal (user_id, action, detail) values (auth.uid(), case when p_ok then 'Paiement validé' else 'Paiement refusé' end, p.recu);
end $$;

revoke execute on function public.joindre_preuve(uuid, text, text, text) from public, anon;
revoke execute on function public.valider_paiement(uuid, boolean, text) from public, anon;
revoke execute on function public.enregistrer_push(text, text, text) from public, anon;
revoke execute on function public.supprimer_push(text) from public, anon;
grant execute on function public.joindre_preuve(uuid, text, text, text), public.valider_paiement(uuid, boolean, text), public.enregistrer_push(text, text, text), public.supprimer_push(text) to authenticated;
