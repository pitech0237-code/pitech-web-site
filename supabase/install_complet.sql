-- Pi-Shop V3 · installation complète (tables, règles, données de départ) (fichier généré par tools/build-install.py : ne pas modifier à la main)


/* ============================== 001_schema.sql ============================== */
-- Pi-Shop V2 : schéma complet (PostgreSQL / Supabase) avec sécurité par ligne (RLS).
-- À exécuter une fois dans Supabase > SQL Editor, puis seed.sql.
create extension if not exists pgcrypto;

/* ===== Tables ===== */
create table public.profils (
  id uuid primary key references auth.users on delete cascade,
  nom text, tel text, email text,
  role text not null default 'client' check (role in ('client','vendeur','livreur','admin')),
  statut text not null default 'actif' check (statut in ('actif','en_attente','suspendu')),
  cree_le timestamptz not null default now());
create table public.clients (id uuid primary key references public.profils on delete cascade, cree_le timestamptz not null default now());
create table public.vendeurs (id uuid primary key references public.profils on delete cascade, boutique text not null, whatsapp text, lieu text, solde integer not null default 0 check (solde >= 0), cree_le timestamptz not null default now());
create table public.livreurs (id uuid primary key references public.profils on delete cascade, zone text, vehicule text, cree_le timestamptz not null default now());
create table public.administrateurs (id uuid primary key references public.profils on delete cascade, cree_le timestamptz not null default now());
create table public.categories (id uuid primary key default gen_random_uuid(), nom text not null, slug text not null unique, actif boolean not null default true, cree_le timestamptz not null default now());
create table public.zones (id uuid primary key default gen_random_uuid(), libelle text not null, frais integer not null check (frais >= 0), actif boolean not null default true, cree_le timestamptz not null default now());
create table public.creneaux (id uuid primary key default gen_random_uuid(), libelle text not null, debut text not null, fin text not null, max integer not null default 6 check (max > 0), actif boolean not null default true, cree_le timestamptz not null default now());
create table public.produits (
  id uuid primary key default gen_random_uuid(),
  vendeur_id uuid not null references public.vendeurs on delete cascade,
  categorie text references public.categories(slug) on update cascade on delete set null,
  titre text not null, description text,
  prix integer not null check (prix >= 0), prix_promo integer check (prix_promo >= 0),
  stock integer not null default 0 check (stock >= 0),
  lieu text, image text, actif boolean not null default true, cree_le timestamptz not null default now());
create table public.commandes (
  id uuid primary key default gen_random_uuid(), ref text not null unique,
  client_id uuid references public.profils on delete set null,
  nom text not null, tel text not null, adresse text not null, zone text, lat double precision, lng double precision,
  date_creneau date not null, creneau_id uuid not null references public.creneaux,
  mode text not null default 'web' check (mode in ('web','whatsapp')),
  statut text not null default 'attente' check (statut in ('attente','confirmee','preparation','livraison','livree','annulee')),
  sous_total integer not null, livraison integer not null, total integer not null,
  taux_acompte smallint not null default 30 check (taux_acompte between 10 and 50),   -- acompte choisi par le client : 10 à 50 %
  acompte integer not null, solde integer not null,
  livreur_id uuid references public.profils on delete set null,
  cree_le timestamptz not null default now());
create table public.lignes_commande (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references public.commandes on delete cascade,
  produit_id uuid references public.produits on delete set null,
  vendeur_id uuid references public.vendeurs on delete set null,
  titre text not null, options jsonb not null default '{}', note text,
  qte integer not null check (qte > 0), prix integer not null, cree_le timestamptz not null default now());
create table public.paiements (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references public.commandes on delete cascade,
  type text not null check (type in ('acompte','solde')), montant integer not null,
  moyen text, payeur text, ref_tx text,
  statut text not null default 'attente' check (statut in ('attente','paye','echec')),
  recu text, cree_le timestamptz not null default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profils on delete cascade, titre text, texte text, lu boolean not null default false, cree_le timestamptz not null default now());
create table public.messages (id uuid primary key default gen_random_uuid(), de_id uuid references public.profils on delete set null, a_id uuid references public.profils on delete set null, commande_id uuid references public.commandes on delete set null, nom text, tel text, texte text not null, cree_le timestamptz not null default now());
create table public.favoris (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profils on delete cascade, produit_id uuid not null references public.produits on delete cascade, cree_le timestamptz not null default now(), unique (user_id, produit_id));
create table public.adresses (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profils on delete cascade, libelle text not null, zone text, adresse text not null, lat double precision, lng double precision, cree_le timestamptz not null default now());
create table public.retraits (id uuid primary key default gen_random_uuid(), vendeur_id uuid not null references public.vendeurs on delete cascade, montant integer not null check (montant > 0), statut text not null default 'attente' check (statut in ('attente','paye','refuse')), cree_le timestamptz not null default now());
create table public.journal (id uuid primary key default gen_random_uuid(), user_id uuid references public.profils on delete set null, action text not null, detail text, cree_le timestamptz not null default now());
create sequence public.seq_commande;

create index on public.commandes (date_creneau, creneau_id);
create index on public.commandes (client_id);
create index on public.commandes (livreur_id);
create index on public.lignes_commande (commande_id);
create index on public.lignes_commande (vendeur_id);
create index on public.produits (vendeur_id);
create index on public.paiements (commande_id);
create index on public.notifications (user_id, lu);
create index on public.favoris (user_id);
create index on public.adresses (user_id);
create index on public.retraits (vendeur_id);
create index on public.messages (a_id);

/* ===== Fonctions d'aide (security definer : évitent les récursions RLS) ===== */
create or replace function public.role_courant() returns text language sql stable security definer set search_path = public
as $$ select role from public.profils where id = auth.uid() and statut = 'actif' $$;
create or replace function public.est_admin() returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.role_courant() = 'admin', false) $$;
create or replace function public.acteur_commande(cid uuid) returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.commandes where id = cid and (client_id = auth.uid() or livreur_id = auth.uid())) $$;
create or replace function public.vendeur_a_ligne(cid uuid) returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.lignes_commande where commande_id = cid and vendeur_id = auth.uid()) $$;

/* ===== Création automatique du profil à l'inscription ===== */
create or replace function public.nouvel_utilisateur() returns trigger language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'role', 'client');
        n text := coalesce(nullif(new.raw_user_meta_data->>'nom', ''), nullif(new.raw_user_meta_data->>'full_name', ''), nullif(new.raw_user_meta_data->>'name', ''), split_part(coalesce(new.email, new.phone, 'client'), '@', 1));
begin
  if r not in ('client','vendeur','livreur') then r := 'client'; end if;   -- admin : jamais via inscription
  insert into public.profils (id, nom, tel, email, role, statut) values (new.id, n, new.phone, new.email, r, case when r = 'client' then 'actif' else 'en_attente' end);
  if r = 'client' then insert into public.clients (id) values (new.id);
  elsif r = 'vendeur' then insert into public.vendeurs (id, boutique, whatsapp) values (new.id, n, new.phone);
  else insert into public.livreurs (id) values (new.id); end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.nouvel_utilisateur();

/* ===== Protection des champs sensibles ===== */
create or replace function public.protege_profil() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.est_admin() and (new.role <> old.role or new.statut <> old.statut) then raise exception 'Modification interdite'; end if;
  return new;
end $$;
create trigger t_protege_profil before update on public.profils for each row execute function public.protege_profil();
create or replace function public.protege_solde() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.solde <> old.solde and auth.uid() is not null and not public.est_admin() and coalesce(current_setting('app.interne', true), '') <> '1' then raise exception 'Solde non modifiable'; end if;
  return new;
end $$;
create trigger t_protege_solde before update on public.vendeurs for each row execute function public.protege_solde();

/* ===== Sécurité par ligne (RLS) ===== */
do $$ declare t text; begin
  foreach t in array array['profils','clients','vendeurs','livreurs','administrateurs','categories','zones','creneaux','produits','commandes','lignes_commande','paiements','notifications','messages','favoris','adresses','retraits','journal']
  loop execute format('alter table public.%I enable row level security', t);
       execute format('create policy %I on public.%I for all using (public.est_admin()) with check (public.est_admin())', 'admin_' || t, t);
  end loop; end $$;

create policy profils_sel on public.profils for select using (id = auth.uid());
create policy profils_upd on public.profils for update using (id = auth.uid()) with check (id = auth.uid());
create policy clients_sel on public.clients for select using (id = auth.uid());
create policy vendeurs_sel on public.vendeurs for select using (id = auth.uid());
create policy vendeurs_upd on public.vendeurs for update using (id = auth.uid()) with check (id = auth.uid());   -- le solde reste protégé par le trigger t_protege_solde
create policy livreurs_sel on public.livreurs for select using (id = auth.uid());
create policy livreurs_upd on public.livreurs for update using (id = auth.uid()) with check (id = auth.uid());
create policy categories_pub on public.categories for select using (actif);
create policy zones_pub on public.zones for select using (actif);
create policy creneaux_pub on public.creneaux for select using (actif);
create policy produits_sel on public.produits for select using (actif or vendeur_id = auth.uid());
create policy produits_ins on public.produits for insert with check (vendeur_id = auth.uid() and public.role_courant() = 'vendeur');
create policy produits_upd on public.produits for update using (vendeur_id = auth.uid()) with check (vendeur_id = auth.uid());
create policy produits_del on public.produits for delete using (vendeur_id = auth.uid());
create policy commandes_sel on public.commandes for select using (client_id = auth.uid() or livreur_id = auth.uid() or public.vendeur_a_ligne(id));
create policy lignes_sel on public.lignes_commande for select using (vendeur_id = auth.uid() or public.acteur_commande(commande_id));
create policy paiements_sel on public.paiements for select using (public.acteur_commande(commande_id));
create policy notif_sel on public.notifications for select using (user_id = auth.uid());
create policy notif_upd on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy messages_ins on public.messages for insert with check ((de_id is null or de_id = auth.uid()) and a_id is null and char_length(texte) <= 2000);
create policy messages_sel on public.messages for select using (de_id = auth.uid() or a_id = auth.uid());
create policy favoris_own on public.favoris for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy adresses_own on public.adresses for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy retraits_sel on public.retraits for select using (vendeur_id = auth.uid());
create policy retraits_ins on public.retraits for insert with check (vendeur_id = auth.uid() and public.role_courant() = 'vendeur' and statut = 'attente');
create policy journal_ins on public.journal for insert with check (user_id = auth.uid());

/* ===== Fonctions métier (appelées via rpc) ===== */
-- Places déjà prises par créneau pour une date (lisible par tous, sans exposer les commandes)
create or replace function public.charge_creneaux(p_date date) returns table (creneau_id uuid, n integer) language sql stable security definer set search_path = public
as $$ select creneau_id, count(*)::int from public.commandes where date_creneau = p_date and statut <> 'annulee' group by creneau_id $$;

-- Création d'une commande : prix, stock, créneau (6 max) et acompte (10 à 50 %, choisi par le client) calculés côté serveur
create or replace function public.creer_commande(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare z public.zones; cr public.creneaux; o public.commandes; it jsonb; pr public.produits;
        sub integer := 0; tot integer; dep integer; v_ref text; n integer; q integer; taux integer;
begin
  if coalesce(trim(p->>'nom'), '') = '' or coalesce(trim(p->>'tel'), '') = '' or coalesce(trim(p->>'adresse'), '') = '' then raise exception 'Nom, téléphone et adresse obligatoires'; end if;
  select * into z from public.zones where id = (p->>'zone')::uuid and actif; if not found then raise exception 'Zone de livraison invalide'; end if;
  select * into cr from public.creneaux where id = (p->>'creneau_id')::uuid and actif; if not found then raise exception 'Créneau invalide'; end if;
  if (p->>'date')::date < current_date then raise exception 'Date passée'; end if;
  perform pg_advisory_xact_lock(hashtext((p->>'date') || cr.id::text));
  select count(*) into n from public.commandes where date_creneau = (p->>'date')::date and creneau_id = cr.id and statut <> 'annulee';
  if n >= cr.max then raise exception 'Ce créneau est complet'; end if;
  taux := coalesce(nullif(p->>'taux', '')::int, 30);
  if taux < 10 or taux > 50 then raise exception 'Acompte invalide : choisissez entre 10 %% et 50 %%'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'Panier vide'; end if;
  for it in select * from jsonb_array_elements(p->'items') loop
    q := (it->>'qte')::int; if q < 1 or q > 99 then raise exception 'Quantité invalide'; end if;
    select * into pr from public.produits where id = (it->>'id')::uuid and actif for update;
    if not found then raise exception 'Produit indisponible'; end if;
    if pr.stock < q then raise exception 'Stock insuffisant : %', pr.titre; end if;
    sub := sub + coalesce(pr.prix_promo, pr.prix) * q;
  end loop;
  tot := sub + z.frais; dep := ceil(tot * taux / 100.0)::int;    -- acompte à la commande, le solde est payé à la livraison
  v_ref := 'CMD-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.seq_commande')::text, 4, '0');
  insert into public.commandes (ref, client_id, nom, tel, adresse, zone, lat, lng, date_creneau, creneau_id, mode, sous_total, livraison, total, taux_acompte, acompte, solde)
  values (v_ref, auth.uid(), trim(p->>'nom'), trim(p->>'tel'), trim(p->>'adresse'), z.libelle, nullif(p->>'lat', '')::float8, nullif(p->>'lng', '')::float8,
          (p->>'date')::date, cr.id, case when p->>'mode' = 'whatsapp' then 'whatsapp' else 'web' end, sub, z.frais, tot, taux, dep, tot - dep) returning * into o;
  for it in select * from jsonb_array_elements(p->'items') loop
    select * into pr from public.produits where id = (it->>'id')::uuid; q := (it->>'qte')::int;
    insert into public.lignes_commande (commande_id, produit_id, vendeur_id, titre, options, note, qte, prix)
    values (o.id, pr.id, pr.vendeur_id, pr.titre, coalesce(it->'options', '{}'::jsonb), it->>'note', q, coalesce(pr.prix_promo, pr.prix));
    update public.produits set stock = stock - q where id = pr.id;
  end loop;
  insert into public.paiements (commande_id, type, montant, moyen, payeur, ref_tx, recu) values
    (o.id, 'acompte', dep, coalesce(nullif(p->>'moyen', ''), 'À confirmer sur WhatsApp'), p->>'payeur', p->>'ref_tx', v_ref || '-A'),
    (o.id, 'solde', tot - dep, 'À la livraison', null, null, v_ref || '-S');
  insert into public.notifications (user_id, titre, texte) select id, 'Nouvelle commande', v_ref from public.profils where role = 'admin' and statut = 'actif';
  insert into public.notifications (user_id, titre, texte) select distinct vendeur_id, 'Nouvelle commande', v_ref from public.lignes_commande where commande_id = o.id and vendeur_id is not null;
  return jsonb_build_object('ref', v_ref, 'tel', o.tel);
end $$;

-- Suivi public : numéro de commande + téléphone
create or replace function public.suivi_commande(p_ref text, p_tel text) returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(c) || jsonb_build_object(
    'lignes', (select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) from public.lignes_commande l where l.commande_id = c.id),
    'paiements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.paiements x where x.commande_id = c.id),
    'creneau', (select to_jsonb(k) from public.creneaux k where k.id = c.creneau_id),
    'livreur', (select jsonb_build_object('nom', u.nom, 'tel', u.tel) from public.profils u where u.id = c.livreur_id))
  from public.commandes c
  where c.ref = upper(trim(p_ref)) and right(regexp_replace(c.tel, '\D', '', 'g'), 9) = right(regexp_replace(p_tel, '\D', '', 'g'), 9) $$;

-- Modification du créneau tant que la commande est « en attente »
create or replace function public.changer_creneau(p_ref text, p_tel text, p_date date, p_creneau uuid) returns void language plpgsql security definer set search_path = public as $$
declare o public.commandes; cr public.creneaux; n integer;
begin
  select * into o from public.commandes where ref = upper(trim(p_ref)) and (right(regexp_replace(tel, '\D', '', 'g'), 9) = right(regexp_replace(p_tel, '\D', '', 'g'), 9) or client_id = auth.uid()) for update;
  if not found then raise exception 'Commande introuvable'; end if;
  if o.statut <> 'attente' then raise exception 'Modification impossible : commande déjà validée'; end if;
  select * into cr from public.creneaux where id = p_creneau and actif; if not found then raise exception 'Créneau invalide'; end if;
  if p_date < current_date then raise exception 'Date passée'; end if;
  perform pg_advisory_xact_lock(hashtext(p_date::text || cr.id::text));
  select count(*) into n from public.commandes where date_creneau = p_date and creneau_id = cr.id and statut <> 'annulee' and id <> o.id;
  if n >= cr.max then raise exception 'Ce créneau est complet'; end if;
  update public.commandes set date_creneau = p_date, creneau_id = cr.id where id = o.id;
end $$;

-- Changement de statut contrôlé par rôle ; à la livraison : solde encaissé + portefeuille vendeur (90 %)
create or replace function public.maj_statut(p_id uuid, p_statut text) returns void language plpgsql security definer set search_path = public as $$
declare o public.commandes; r text := public.role_courant(); autorise boolean := false;
begin
  if p_statut not in ('attente','confirmee','preparation','livraison','livree','annulee') then raise exception 'Statut invalide'; end if;
  select * into o from public.commandes where id = p_id for update; if not found then raise exception 'Commande introuvable'; end if;
  if r = 'admin' then autorise := true;
  elsif r = 'vendeur' then autorise := public.vendeur_a_ligne(p_id) and o.statut = 'confirmee' and p_statut = 'preparation';
  elsif r = 'livreur' then autorise := o.livreur_id = auth.uid() and p_statut in ('livraison','livree') and o.statut in ('confirmee','preparation','livraison');
  end if;
  if o.client_id = auth.uid() and o.statut = 'attente' and p_statut = 'annulee' then autorise := true; end if;
  if not autorise then raise exception 'Action non autorisée'; end if;
  perform set_config('app.interne', '1', true);
  update public.commandes set statut = p_statut where id = p_id;
  if p_statut = 'livree' and o.statut <> 'livree' then
    update public.paiements set statut = 'paye' where commande_id = p_id and type = 'solde';
    update public.vendeurs v set solde = v.solde + s.net from (select vendeur_id, floor(sum(prix * qte) * 0.9)::int as net from public.lignes_commande where commande_id = p_id group by vendeur_id) s where v.id = s.vendeur_id;
  end if;
  if p_statut = 'annulee' and o.statut <> 'annulee' then
    update public.produits p set stock = p.stock + s.q from (select produit_id, sum(qte)::int as q from public.lignes_commande where commande_id = p_id group by produit_id) s where p.id = s.produit_id;
  end if;
  if o.client_id is not null then insert into public.notifications (user_id, titre, texte) values (o.client_id, 'Commande ' || o.ref, 'Statut : ' || p_statut); end if;
end $$;

/* ===== Droits d'exécution : les fonctions techniques ne sont pas appelables depuis l'API publique ===== */
revoke execute on function public.nouvel_utilisateur() from public, anon, authenticated;
revoke execute on function public.protege_profil() from public, anon, authenticated;
revoke execute on function public.protege_solde() from public, anon, authenticated;


/* ============================== 002_storage.sql ============================== */
-- Photos produits : bucket public en lecture, envoi réservé aux vendeurs (dossier = leur identifiant). Relançable sans erreur.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produits', 'produits', true, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
drop policy if exists produits_lecture on storage.objects;
drop policy if exists produits_envoi on storage.objects;
drop policy if exists produits_suppression on storage.objects;
create policy produits_lecture on storage.objects for select using (bucket_id = 'produits');
create policy produits_envoi on storage.objects for insert to authenticated with check (bucket_id = 'produits' and (storage.foldername(name))[1] = auth.uid()::text and public.role_courant() = 'vendeur');
create policy produits_suppression on storage.objects for delete to authenticated using (bucket_id = 'produits' and (storage.foldername(name))[1] = auth.uid()::text);


/* ============================== 003_acompte_variable.sql ============================== */
-- Pi-Shop V2 : mise à niveau d'une base créée avec l'ancienne version de 001_schema.sql (acompte fixe 50 %).
-- À exécuter UNE fois dans Supabase > SQL Editor. Sans danger si relancé. Inutile pour une installation neuve (001 contient déjà tout).

/* 1. Acompte variable : 10 à 50 % choisi par le client */
alter table public.commandes add column if not exists taux_acompte smallint not null default 50;   -- les anciennes commandes étaient à 50 %
alter table public.commandes alter column taux_acompte set default 30;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'commandes_taux_acompte_check') then
    alter table public.commandes add constraint commandes_taux_acompte_check check (taux_acompte between 10 and 50);
  end if;
end $$;

create or replace function public.creer_commande(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare z public.zones; cr public.creneaux; o public.commandes; it jsonb; pr public.produits;
        sub integer := 0; tot integer; dep integer; v_ref text; n integer; q integer; taux integer;
begin
  if coalesce(trim(p->>'nom'), '') = '' or coalesce(trim(p->>'tel'), '') = '' or coalesce(trim(p->>'adresse'), '') = '' then raise exception 'Nom, téléphone et adresse obligatoires'; end if;
  select * into z from public.zones where id = (p->>'zone')::uuid and actif; if not found then raise exception 'Zone de livraison invalide'; end if;
  select * into cr from public.creneaux where id = (p->>'creneau_id')::uuid and actif; if not found then raise exception 'Créneau invalide'; end if;
  if (p->>'date')::date < current_date then raise exception 'Date passée'; end if;
  perform pg_advisory_xact_lock(hashtext((p->>'date') || cr.id::text));
  select count(*) into n from public.commandes where date_creneau = (p->>'date')::date and creneau_id = cr.id and statut <> 'annulee';
  if n >= cr.max then raise exception 'Ce créneau est complet'; end if;
  taux := coalesce(nullif(p->>'taux', '')::int, 30);
  if taux < 10 or taux > 50 then raise exception 'Acompte invalide : choisissez entre 10 %% et 50 %%'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'Panier vide'; end if;
  for it in select * from jsonb_array_elements(p->'items') loop
    q := (it->>'qte')::int; if q < 1 or q > 99 then raise exception 'Quantité invalide'; end if;
    select * into pr from public.produits where id = (it->>'id')::uuid and actif for update;
    if not found then raise exception 'Produit indisponible'; end if;
    if pr.stock < q then raise exception 'Stock insuffisant : %', pr.titre; end if;
    sub := sub + coalesce(pr.prix_promo, pr.prix) * q;
  end loop;
  tot := sub + z.frais; dep := ceil(tot * taux / 100.0)::int;    -- acompte à la commande, le solde est payé à la livraison
  v_ref := 'CMD-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.seq_commande')::text, 4, '0');
  insert into public.commandes (ref, client_id, nom, tel, adresse, zone, lat, lng, date_creneau, creneau_id, mode, sous_total, livraison, total, taux_acompte, acompte, solde)
  values (v_ref, auth.uid(), trim(p->>'nom'), trim(p->>'tel'), trim(p->>'adresse'), z.libelle, nullif(p->>'lat', '')::float8, nullif(p->>'lng', '')::float8,
          (p->>'date')::date, cr.id, case when p->>'mode' = 'whatsapp' then 'whatsapp' else 'web' end, sub, z.frais, tot, taux, dep, tot - dep) returning * into o;
  for it in select * from jsonb_array_elements(p->'items') loop
    select * into pr from public.produits where id = (it->>'id')::uuid; q := (it->>'qte')::int;
    insert into public.lignes_commande (commande_id, produit_id, vendeur_id, titre, options, note, qte, prix)
    values (o.id, pr.id, pr.vendeur_id, pr.titre, coalesce(it->'options', '{}'::jsonb), it->>'note', q, coalesce(pr.prix_promo, pr.prix));
    update public.produits set stock = stock - q where id = pr.id;
  end loop;
  insert into public.paiements (commande_id, type, montant, moyen, payeur, ref_tx, recu) values
    (o.id, 'acompte', dep, coalesce(nullif(p->>'moyen', ''), 'À confirmer sur WhatsApp'), p->>'payeur', p->>'ref_tx', v_ref || '-A'),
    (o.id, 'solde', tot - dep, 'À la livraison', null, null, v_ref || '-S');
  insert into public.notifications (user_id, titre, texte) select id, 'Nouvelle commande', v_ref from public.profils where role = 'admin' and statut = 'actif';
  insert into public.notifications (user_id, titre, texte) select distinct vendeur_id, 'Nouvelle commande', v_ref from public.lignes_commande where commande_id = o.id and vendeur_id is not null;
  return jsonb_build_object('ref', v_ref, 'tel', o.tel);
end $$;

/* 2. Connexion Google : nom récupéré depuis le profil Google */
create or replace function public.nouvel_utilisateur() returns trigger language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'role', 'client');
        n text := coalesce(nullif(new.raw_user_meta_data->>'nom', ''), nullif(new.raw_user_meta_data->>'full_name', ''), nullif(new.raw_user_meta_data->>'name', ''), split_part(coalesce(new.email, new.phone, 'client'), '@', 1));
begin
  if r not in ('client','vendeur','livreur') then r := 'client'; end if;   -- admin : jamais via inscription
  insert into public.profils (id, nom, tel, email, role, statut) values (new.id, n, new.phone, new.email, r, case when r = 'client' then 'actif' else 'en_attente' end);
  if r = 'client' then insert into public.clients (id) values (new.id);
  elsif r = 'vendeur' then insert into public.vendeurs (id, boutique, whatsapp) values (new.id, n, new.phone);
  else insert into public.livreurs (id) values (new.id); end if;
  return new;
end $$;

/* 3. Règles RLS plus strictes */
drop policy if exists clients_own on public.clients;   drop policy if exists clients_sel on public.clients;
drop policy if exists vendeurs_own on public.vendeurs; drop policy if exists vendeurs_sel on public.vendeurs; drop policy if exists vendeurs_upd on public.vendeurs;
drop policy if exists livreurs_own on public.livreurs; drop policy if exists livreurs_sel on public.livreurs; drop policy if exists livreurs_upd on public.livreurs;
create policy clients_sel on public.clients for select using (id = auth.uid());
create policy vendeurs_sel on public.vendeurs for select using (id = auth.uid());
create policy vendeurs_upd on public.vendeurs for update using (id = auth.uid()) with check (id = auth.uid());
create policy livreurs_sel on public.livreurs for select using (id = auth.uid());
create policy livreurs_upd on public.livreurs for update using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists messages_ins on public.messages;
create policy messages_ins on public.messages for insert with check ((de_id is null or de_id = auth.uid()) and a_id is null and char_length(texte) <= 2000);

/* 4. Index et droits */
create index if not exists idx_notifications_user_lu on public.notifications (user_id, lu);
create index if not exists idx_favoris_user on public.favoris (user_id);
create index if not exists idx_adresses_user on public.adresses (user_id);
create index if not exists idx_retraits_vendeur on public.retraits (vendeur_id);
create index if not exists idx_messages_a on public.messages (a_id);
revoke execute on function public.nouvel_utilisateur() from public, anon, authenticated;
revoke execute on function public.protege_profil() from public, anon, authenticated;
revoke execute on function public.protege_solde() from public, anon, authenticated;


/* ============================== 004_catalogue.sql ============================== */
-- Pi-Shop V3 · Module 2 : catalogue complet.
-- À exécuter dans Supabase > SQL Editor après 001, 002 et 003. Sans danger si relancé.
-- Contenu : sous-catégories, marques, boutiques, galerie photos, variantes (couleur / taille), stock,
--           avis et notes, historique de navigation, ventes, vues de la boutique, recommandations.

/* ===== 1. Sous-catégories : une catégorie peut avoir un parent ===== */
alter table public.categories add column if not exists parent_id uuid references public.categories(id) on delete set null;
alter table public.categories add column if not exists position integer not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'categories_parent_check') then
    alter table public.categories add constraint categories_parent_check check (parent_id is null or parent_id <> id);
  end if;
end $$;
create index if not exists categories_parent_idx on public.categories (parent_id);

/* ===== 2. Marques et boutiques ===== */
create table if not exists public.marques (
  id uuid primary key default gen_random_uuid(), nom text not null, slug text not null unique,
  logo text, actif boolean not null default true, cree_le timestamptz not null default now());

create table if not exists public.boutiques (
  id uuid primary key default gen_random_uuid(),
  vendeur_id uuid not null references public.vendeurs on delete cascade,
  nom text not null, slug text not null unique, description text, logo text,
  actif boolean not null default true, cree_le timestamptz not null default now());
create index if not exists boutiques_vendeur_idx on public.boutiques (vendeur_id);

/* ===== 3. Produits : nouveaux champs ===== */
alter table public.produits add column if not exists marque_id uuid references public.marques(id) on delete set null;
alter table public.produits add column if not exists boutique_id uuid references public.boutiques(id) on delete set null;
alter table public.produits add column if not exists poids_g integer check (poids_g is null or poids_g >= 0);
alter table public.produits add column if not exists dimensions text;
alter table public.produits add column if not exists vignette text;        -- miniature (300 px) de la photo principale : listes légères
alter table public.produits add column if not exists ventes integer not null default 0 check (ventes >= 0);
alter table public.produits add column if not exists note_moyenne numeric(2,1) not null default 0;
alter table public.produits add column if not exists nb_avis integer not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'produits_promo_check') then
    alter table public.produits add constraint produits_promo_check check (prix_promo is null or prix_promo < prix) not valid;
  end if;
end $$;
create index if not exists produits_categorie_idx on public.produits (categorie) where actif;
create index if not exists produits_marque_idx on public.produits (marque_id);
create index if not exists produits_boutique_idx on public.produits (boutique_id);
create index if not exists produits_nouveaux_idx on public.produits (cree_le desc) where actif;
create index if not exists produits_ventes_idx on public.produits (ventes desc) where actif;
create index if not exists produits_promo_idx on public.produits (prix_promo) where actif and prix_promo is not null;

/* ===== 4. Galerie photos et variantes ===== */
create table if not exists public.produit_images (
  id uuid primary key default gen_random_uuid(),
  produit_id uuid not null references public.produits on delete cascade,
  url text not null, vignette text, alt text, position integer not null default 0,
  cree_le timestamptz not null default now());
create index if not exists produit_images_produit_idx on public.produit_images (produit_id, position);

create table if not exists public.variantes (
  id uuid primary key default gen_random_uuid(),
  produit_id uuid not null references public.produits on delete cascade,
  couleur text, taille text, sku text,
  supplement integer not null default 0 check (supplement >= 0),     -- ajouté au prix du produit
  stock integer not null default 0 check (stock >= 0),
  actif boolean not null default true, cree_le timestamptz not null default now(),
  check (couleur is not null or taille is not null));
create unique index if not exists variantes_unique_idx on public.variantes (produit_id, coalesce(couleur, ''), coalesce(taille, ''));
alter table public.lignes_commande add column if not exists variante_id uuid references public.variantes(id) on delete set null;

/* ===== 5. Avis, notes et historique de navigation ===== */
create table if not exists public.avis (
  id uuid primary key default gen_random_uuid(),
  produit_id uuid not null references public.produits on delete cascade,
  user_id uuid not null references public.profils on delete cascade,
  note smallint not null check (note between 1 and 5), commentaire text check (char_length(commentaire) <= 1000),
  cree_le timestamptz not null default now(), unique (produit_id, user_id));
create index if not exists avis_produit_idx on public.avis (produit_id);

create table if not exists public.historique_vues (
  user_id uuid not null references public.profils on delete cascade,
  produit_id uuid not null references public.produits on delete cascade,
  vu_le timestamptz not null default now(), primary key (user_id, produit_id));
create index if not exists historique_vues_recent_idx on public.historique_vues (user_id, vu_le desc);

/* ===== 6. Fonctions et triggers ===== */
-- Vrai si l'utilisateur connecté a reçu une commande contenant ce produit (condition pour laisser un avis).
create or replace function public.a_achete(p_produit uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.lignes_commande l join public.commandes c on c.id = l.commande_id
                 where l.produit_id = p_produit and c.client_id = auth.uid() and c.statut = 'livree') $$;

-- Le stock du produit = somme des stocks de ses variantes actives (quand il en a).
create or replace function public.sync_stock_produit() returns trigger language plpgsql security definer set search_path = public as $$
declare pid uuid := coalesce(new.produit_id, old.produit_id);
begin
  update public.produits set stock = coalesce((select sum(stock) from public.variantes where produit_id = pid and actif), 0)
   where id = pid and exists (select 1 from public.variantes where produit_id = pid and actif);
  return null;
end $$;
drop trigger if exists variantes_stock on public.variantes;
create trigger variantes_stock after insert or update or delete on public.variantes for each row execute function public.sync_stock_produit();

-- Note moyenne et nombre d'avis, recalculés à chaque avis.
create or replace function public.sync_note_produit() returns trigger language plpgsql security definer set search_path = public as $$
declare pid uuid := coalesce(new.produit_id, old.produit_id);
begin
  update public.produits p set nb_avis = s.n, note_moyenne = s.m
    from (select count(*)::int n, coalesce(round(avg(note), 1), 0) m from public.avis where produit_id = pid) s where p.id = pid;
  return null;
end $$;
drop trigger if exists avis_note on public.avis;
create trigger avis_note after insert or update or delete on public.avis for each row execute function public.sync_note_produit();

-- Compteur de ventes : incrémenté une seule fois, au passage de la commande à « livrée ».
create or replace function public.sync_ventes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.statut = 'livree' and old.statut <> 'livree' then
    update public.produits p set ventes = p.ventes + l.q
      from (select produit_id, sum(qte)::int q from public.lignes_commande where commande_id = new.id and produit_id is not null group by produit_id) l
     where p.id = l.produit_id;
  end if;
  return null;
end $$;
drop trigger if exists commandes_ventes on public.commandes;
create trigger commandes_ventes after update of statut on public.commandes for each row execute function public.sync_ventes();

-- Un vendeur ne peut pas modifier lui-même les ventes ni les notes (seuls les triggers ci-dessus le font).
create or replace function public.protege_stats_produit() returns trigger language plpgsql as $$
begin
  if pg_trigger_depth() = 1 and auth.uid() is not null and not public.est_admin() then
    new.ventes := old.ventes; new.note_moyenne := old.note_moyenne; new.nb_avis := old.nb_avis;
  end if;
  return new;
end $$;
drop trigger if exists produits_stats on public.produits;
create trigger produits_stats before update on public.produits for each row execute function public.protege_stats_produit();

-- Commande avec variantes : le client indique variante_id pour les produits qui en ont ; le stock de la variante est décrémenté.
create or replace function public.creer_commande(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare z public.zones; cr public.creneaux; o public.commandes; it jsonb; pr public.produits; v public.variantes;
        sub integer := 0; tot integer; dep integer; v_ref text; n integer; q integer; taux integer; unit integer;
begin
  if coalesce(trim(p->>'nom'), '') = '' or coalesce(trim(p->>'tel'), '') = '' or coalesce(trim(p->>'adresse'), '') = '' then raise exception 'Nom, téléphone et adresse obligatoires'; end if;
  select * into z from public.zones where id = (p->>'zone')::uuid and actif; if not found then raise exception 'Zone de livraison invalide'; end if;
  select * into cr from public.creneaux where id = (p->>'creneau_id')::uuid and actif; if not found then raise exception 'Créneau invalide'; end if;
  if (p->>'date')::date < current_date then raise exception 'Date passée'; end if;
  perform pg_advisory_xact_lock(hashtext((p->>'date') || cr.id::text));
  select count(*) into n from public.commandes where date_creneau = (p->>'date')::date and creneau_id = cr.id and statut <> 'annulee';
  if n >= cr.max then raise exception 'Ce créneau est complet'; end if;
  taux := coalesce(nullif(p->>'taux', '')::int, 30);
  if taux < 10 or taux > 50 then raise exception 'Acompte invalide : choisissez entre 10 %% et 50 %%'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'Panier vide'; end if;
  for it in select * from jsonb_array_elements(p->'items') loop
    q := (it->>'qte')::int; if q < 1 or q > 99 then raise exception 'Quantité invalide'; end if;
    select * into pr from public.produits where id = (it->>'id')::uuid and actif for update;
    if not found then raise exception 'Produit indisponible'; end if;
    v := null; unit := coalesce(pr.prix_promo, pr.prix);
    if exists (select 1 from public.variantes where produit_id = pr.id and actif) then
      select * into v from public.variantes where id = nullif(it->>'variante_id', '')::uuid and produit_id = pr.id and actif for update;
      if v.id is null then raise exception 'Choisissez une variante : %', pr.titre; end if;
      if v.stock < q then raise exception 'Stock insuffisant : %', pr.titre; end if;
      unit := unit + v.supplement;
    elsif pr.stock < q then raise exception 'Stock insuffisant : %', pr.titre; end if;
    sub := sub + unit * q;
  end loop;
  tot := sub + z.frais; dep := ceil(tot * taux / 100.0)::int;    -- acompte à la commande, le solde est payé à la livraison
  v_ref := 'CMD-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.seq_commande')::text, 4, '0');
  insert into public.commandes (ref, client_id, nom, tel, adresse, zone, lat, lng, date_creneau, creneau_id, mode, sous_total, livraison, total, taux_acompte, acompte, solde)
  values (v_ref, auth.uid(), trim(p->>'nom'), trim(p->>'tel'), trim(p->>'adresse'), z.libelle, nullif(p->>'lat', '')::float8, nullif(p->>'lng', '')::float8,
          (p->>'date')::date, cr.id, case when p->>'mode' = 'whatsapp' then 'whatsapp' else 'web' end, sub, z.frais, tot, taux, dep, tot - dep) returning * into o;
  for it in select * from jsonb_array_elements(p->'items') loop
    select * into pr from public.produits where id = (it->>'id')::uuid; q := (it->>'qte')::int;
    v := null;
    if nullif(it->>'variante_id', '') is not null then select * into v from public.variantes where id = (it->>'variante_id')::uuid and produit_id = pr.id; end if;
    insert into public.lignes_commande (commande_id, produit_id, variante_id, vendeur_id, titre, options, note, qte, prix)
    values (o.id, pr.id, v.id, pr.vendeur_id, pr.titre,
            coalesce(it->'options', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('couleur', v.couleur, 'taille', v.taille)),
            it->>'note', q, coalesce(pr.prix_promo, pr.prix) + coalesce(v.supplement, 0));
    if v.id is not null then update public.variantes set stock = stock - q where id = v.id;      -- le trigger met à jour le stock du produit
    else update public.produits set stock = stock - q where id = pr.id; end if;
  end loop;
  insert into public.paiements (commande_id, type, montant, moyen, payeur, ref_tx, recu) values
    (o.id, 'acompte', dep, coalesce(nullif(p->>'moyen', ''), 'À confirmer sur WhatsApp'), p->>'payeur', p->>'ref_tx', v_ref || '-A'),
    (o.id, 'solde', tot - dep, 'À la livraison', null, null, v_ref || '-S');
  insert into public.notifications (user_id, titre, texte) select id, 'Nouvelle commande', v_ref from public.profils where role = 'admin' and statut = 'actif';
  insert into public.notifications (user_id, titre, texte) select distinct vendeur_id, 'Nouvelle commande', v_ref from public.lignes_commande where commande_id = o.id and vendeur_id is not null;
  return jsonb_build_object('ref', v_ref, 'tel', o.tel);
end $$;

-- Adresse web d'une boutique : générée à partir de son nom si elle n'est pas fournie (suffixe aléatoire pour rester unique).
create or replace function public.slug_boutique() returns trigger language plpgsql as $$
begin
  if coalesce(new.slug, '') = '' then
    new.slug := trim(both '-' from lower(regexp_replace(new.nom, '[^a-zA-Z0-9]+', '-', 'g'))) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  end if;
  return new;
end $$;
drop trigger if exists boutiques_slug on public.boutiques;
create trigger boutiques_slug before insert on public.boutiques for each row execute function public.slug_boutique();

/* ===== 7. Sécurité par ligne (RLS) ===== */
do $$ declare t text; begin
  foreach t in array array['marques','boutiques','produit_images','variantes','avis','historique_vues'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'admin_' || t, t);
    execute format('create policy %I on public.%I for all using (public.est_admin()) with check (public.est_admin())', 'admin_' || t, t);
  end loop; end $$;

drop policy if exists marques_pub on public.marques;
create policy marques_pub on public.marques for select using (actif);

drop policy if exists boutiques_sel on public.boutiques;
drop policy if exists boutiques_ins on public.boutiques;
drop policy if exists boutiques_upd on public.boutiques;
drop policy if exists boutiques_del on public.boutiques;
create policy boutiques_sel on public.boutiques for select using (actif or vendeur_id = auth.uid());
create policy boutiques_ins on public.boutiques for insert with check (vendeur_id = auth.uid() and public.role_courant() = 'vendeur');
create policy boutiques_upd on public.boutiques for update using (vendeur_id = auth.uid()) with check (vendeur_id = auth.uid());
create policy boutiques_del on public.boutiques for delete using (vendeur_id = auth.uid());

-- Photos et variantes : lisibles si le produit l'est, modifiables par le vendeur du produit.
do $$ declare t text; begin
  foreach t in array array['produit_images','variantes'] loop
    execute format('drop policy if exists %I on public.%I', t || '_sel', t);
    execute format('drop policy if exists %I on public.%I', t || '_vendeur', t);
    execute format('create policy %I on public.%I for select using (exists (select 1 from public.produits p where p.id = produit_id))', t || '_sel', t);
    execute format('create policy %I on public.%I for all using (exists (select 1 from public.produits p where p.id = produit_id and p.vendeur_id = auth.uid())) with check (exists (select 1 from public.produits p where p.id = produit_id and p.vendeur_id = auth.uid()))', t || '_vendeur', t);
  end loop; end $$;

-- Avis : lecture publique via la vue v_avis ; ici chacun gère les siens, et seulement après une livraison.
drop policy if exists avis_sel on public.avis;
drop policy if exists avis_ins on public.avis;
drop policy if exists avis_upd on public.avis;
drop policy if exists avis_del on public.avis;
create policy avis_sel on public.avis for select using (user_id = auth.uid());
create policy avis_ins on public.avis for insert with check (user_id = auth.uid() and public.a_achete(produit_id));
create policy avis_upd on public.avis for update using (user_id = auth.uid()) with check (user_id = auth.uid() and public.a_achete(produit_id));
create policy avis_del on public.avis for delete using (user_id = auth.uid());

drop policy if exists historique_own on public.historique_vues;
create policy historique_own on public.historique_vues for all using (user_id = auth.uid()) with check (user_id = auth.uid());

/* ===== 8. Vues de la boutique (les règles RLS de l'utilisateur s'appliquent) ===== */
create or replace view public.v_produits with (security_invoker = true) as
select p.id, p.titre, p.description, p.categorie, p.prix, p.prix_promo,
       coalesce(p.prix_promo, p.prix) as prix_actuel,
       case when p.prix_promo is not null and p.prix_promo < p.prix then p.prix end as ancien_prix,
       p.stock, p.stock > 0 as disponible, p.ventes, p.note_moyenne, p.nb_avis, p.poids_g, p.dimensions, p.lieu,
       coalesce(p.image, (select i.url from public.produit_images i where i.produit_id = p.id order by i.position limit 1)) as image,
       p.marque_id, m.nom as marque, p.boutique_id, b.nom as boutique, p.vendeur_id, p.cree_le,
       coalesce(p.vignette, (select i.vignette from public.produit_images i where i.produit_id = p.id order by i.position limit 1)) as vignette
  from public.produits p
  left join public.marques m on m.id = p.marque_id
  left join public.boutiques b on b.id = p.boutique_id
 where p.actif;

-- Les colonnes de la vue ont changé : on la recrée (même chose pour la fonction de recommandations qui en dépend)
drop function if exists public.recommandations(integer);
drop view if exists public.v_produit_detail;
create or replace view public.v_produit_detail with (security_invoker = true) as
select v.*,
       coalesce((select jsonb_agg(jsonb_build_object('url', i.url, 'vignette', i.vignette, 'alt', i.alt) order by i.position) from public.produit_images i where i.produit_id = v.id), '[]'::jsonb) as images,
       coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'couleur', x.couleur, 'taille', x.taille, 'supplement', x.supplement, 'stock', x.stock, 'disponible', x.stock > 0) order by x.couleur, x.taille)
                   from public.variantes x where x.produit_id = v.id and x.actif), '[]'::jsonb) as variantes
  from public.v_produits v;

create or replace view public.v_nouveautes with (security_invoker = true) as
select * from public.v_produits order by cree_le desc limit 48;

create or replace view public.v_promotions with (security_invoker = true) as
select * from public.v_produits where ancien_prix is not null order by (ancien_prix - prix_actuel)::numeric / ancien_prix desc limit 48;

create or replace view public.v_meilleures_ventes with (security_invoker = true) as
select * from public.v_produits where ventes > 0 order by ventes desc, note_moyenne desc limit 48;

-- Avis publics : seul le prénom de l'auteur est exposé.
create or replace view public.v_avis as
select a.id, a.produit_id, a.note, a.commentaire, split_part(pr.nom, ' ', 1) as auteur, a.cree_le
  from public.avis a join public.profils pr on pr.id = a.user_id;

-- Recommandations : produits des catégories que l'utilisateur a mises en favoris ou consultées, puis les plus vendus.
create or replace function public.recommandations(p_limite integer default 12) returns setof public.v_produits language sql stable as $$
  with pref as (
    select p.categorie from public.favoris f join public.produits p on p.id = f.produit_id where f.user_id = auth.uid()
    union all
    select p.categorie from public.historique_vues h join public.produits p on p.id = h.produit_id where h.user_id = auth.uid())
  select v.* from public.v_produits v
   where v.disponible and v.id not in (select produit_id from public.favoris where user_id = auth.uid())
   order by coalesce(v.categorie in (select categorie from pref where categorie is not null), false) desc, v.ventes desc, v.note_moyenne desc, v.cree_le desc
   limit least(coalesce(p_limite, 12), 48) $$;

-- Enregistre la consultation d'un produit (une ligne par produit, la date est mise à jour).
create or replace function public.enregistrer_vue(p_produit uuid) returns void language sql security invoker as $$
  insert into public.historique_vues (user_id, produit_id) select auth.uid(), p_produit where auth.uid() is not null
  on conflict (user_id, produit_id) do update set vu_le = now() $$;


/* ============================== 005_admin.sql ============================== */
-- Pi-Shop V3 · Module 5 : administration.
-- À exécuter dans Supabase > SQL Editor après 004. Sans danger si relancé.
-- Contenu : paramètres modifiables (commission), restitution du stock des variantes à l'annulation,
--           statistiques de l'administrateur en un seul appel, adresses web automatiques des catégories et marques.

/* ===== 1. Paramètres du site (modifiables par l'administrateur, lisibles par tous) ===== */
create table if not exists public.parametres (
  cle text primary key, valeur text not null, maj_le timestamptz not null default now(),
  check (case when cle = 'commission' then valeur ~ '^[0-9]+(\.[0-9]+)?$' and valeur::numeric between 0 and 50 else true end));
alter table public.parametres enable row level security;
drop policy if exists parametres_lecture on public.parametres;
drop policy if exists parametres_admin on public.parametres;
create policy parametres_lecture on public.parametres for select using (true);
create policy parametres_admin on public.parametres for all using (public.est_admin()) with check (public.est_admin());
insert into public.parametres (cle, valeur) values ('commission', '10') on conflict (cle) do nothing;

-- Commission Pi-Shop en pourcentage (10 par défaut)
create or replace function public.commission_pct() returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select valeur::numeric from public.parametres where cle = 'commission'), 10) $$;

/* ===== 2. Changement de statut : commission variable, stock des variantes restitué à l'annulation ===== */
create or replace function public.maj_statut(p_id uuid, p_statut text) returns void language plpgsql security definer set search_path = public as $$
declare o public.commandes; r text := public.role_courant(); autorise boolean := false;
begin
  if p_statut not in ('attente','confirmee','preparation','livraison','livree','annulee') then raise exception 'Statut invalide'; end if;
  select * into o from public.commandes where id = p_id for update; if not found then raise exception 'Commande introuvable'; end if;
  if r = 'admin' then autorise := true;
  elsif r = 'vendeur' then autorise := public.vendeur_a_ligne(p_id) and o.statut = 'confirmee' and p_statut = 'preparation';
  elsif r = 'livreur' then autorise := o.livreur_id = auth.uid() and p_statut in ('livraison','livree') and o.statut in ('confirmee','preparation','livraison');
  end if;
  if o.client_id = auth.uid() and o.statut = 'attente' and p_statut = 'annulee' then autorise := true; end if;
  if not autorise then raise exception 'Action non autorisée'; end if;
  perform set_config('app.interne', '1', true);
  update public.commandes set statut = p_statut where id = p_id;
  if p_statut = 'livree' and o.statut <> 'livree' then
    update public.paiements set statut = 'paye' where commande_id = p_id and type = 'solde';
    update public.vendeurs v set solde = v.solde + s.net
      from (select vendeur_id, floor(sum(prix * qte) * (1 - public.commission_pct() / 100.0))::int as net from public.lignes_commande where commande_id = p_id group by vendeur_id) s
     where v.id = s.vendeur_id;
  end if;
  if p_statut = 'annulee' and o.statut <> 'annulee' then
    update public.variantes x set stock = x.stock + s.q
      from (select variante_id, sum(qte)::int as q from public.lignes_commande where commande_id = p_id and variante_id is not null group by variante_id) s where x.id = s.variante_id;
    update public.produits p set stock = p.stock + s.q
      from (select produit_id, sum(qte)::int as q from public.lignes_commande where commande_id = p_id and variante_id is null and produit_id is not null group by produit_id) s where p.id = s.produit_id;
  end if;
  if o.client_id is not null then insert into public.notifications (user_id, titre, texte) values (o.client_id, 'Commande ' || o.ref, 'Statut : ' || p_statut); end if;
end $$;

/* ===== 3. Adresses web automatiques (catégories et marques) ===== */
create or replace function public.slug_depuis_nom() returns trigger language plpgsql as $$
begin
  if coalesce(new.slug, '') = '' then
    new.slug := trim(both '-' from lower(regexp_replace(new.nom, '[^a-zA-Z0-9]+', '-', 'g'))) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  end if;
  return new;
end $$;
drop trigger if exists categories_slug on public.categories;
create trigger categories_slug before insert on public.categories for each row execute function public.slug_depuis_nom();
drop trigger if exists marques_slug on public.marques;
create trigger marques_slug before insert on public.marques for each row execute function public.slug_depuis_nom();

/* ===== 4. Statistiques de l'administrateur : un seul appel, calcul côté base ===== */
create or replace function public.stats_admin() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.est_admin() then raise exception 'Action non autorisée'; end if;
  return jsonb_build_object(
    'utilisateurs', (select coalesce(jsonb_object_agg(role, n), '{}'::jsonb) from (select role, count(*) n from public.profils group by role) x),
    'a_valider', (select count(*) from public.profils where statut = 'en_attente'),
    'commandes', (select coalesce(jsonb_object_agg(statut, n), '{}'::jsonb) from (select statut, count(*) n from public.commandes group by statut) x),
    'ca_livre', (select coalesce(sum(total), 0) from public.commandes where statut = 'livree'),
    'commission', (select coalesce(round(sum(l.prix * l.qte) * public.commission_pct() / 100.0), 0) from public.lignes_commande l join public.commandes c on c.id = l.commande_id where c.statut = 'livree'),
    'paiements_a_verifier', (select count(*) from public.paiements where statut = 'attente' and type = 'acompte'),
    'retraits_en_attente', (select count(*) from public.retraits where statut = 'attente'),
    'produits_actifs', (select count(*) from public.produits where actif),
    'stock_faible', (select count(*) from public.produits where actif and stock < 5),
    'avis', (select count(*) from public.avis),
    'jours', (select jsonb_agg(jsonb_build_object('jour', d::date, 'commandes', coalesce(c.n, 0), 'ca', coalesce(c.ca, 0)) order by d)
                from generate_series(current_date - 6, current_date, interval '1 day') d
                left join (select cree_le::date j, count(*) n, sum(total) filter (where statut = 'livree') ca from public.commandes where cree_le >= current_date - 6 group by 1) c on c.j = d::date),
    'top_produits', (select coalesce(jsonb_agg(jsonb_build_object('titre', titre, 'ventes', ventes, 'note', note_moyenne)), '[]'::jsonb)
                       from (select titre, ventes, note_moyenne from public.produits where ventes > 0 order by ventes desc limit 5) t));
end $$;
revoke execute on function public.stats_admin() from public, anon;
grant execute on function public.stats_admin() to authenticated;
revoke execute on function public.commission_pct() from public, anon;
grant execute on function public.commission_pct() to authenticated;


/* ============================== 006_livraison.sql ============================== */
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


/* ============================== 007_notifications_paiements.sql ============================== */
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


/* ============================== 008_commandes.sql ============================== */
-- Pi-Shop V3 · Module 8 : commandes.
-- À exécuter dans Supabase > SQL Editor après 007. Sans danger si relancé.
-- Contenu : restitution du stock en un seul endroit, annulation et modification d'une commande « en attente »
--           (client connecté ou invité avec son numéro de commande + téléphone).

/* ===== 1. Restitution du stock (variantes comprises) : une seule fonction, utilisée par toutes les annulations ===== */
create or replace function public.restituer_stock(p_commande uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.variantes x set stock = x.stock + s.q
    from (select variante_id, sum(qte)::int as q from public.lignes_commande where commande_id = p_commande and variante_id is not null group by variante_id) s where x.id = s.variante_id;
  update public.produits p set stock = p.stock + s.q
    from (select produit_id, sum(qte)::int as q from public.lignes_commande where commande_id = p_commande and variante_id is null and produit_id is not null group by produit_id) s where p.id = s.produit_id;
end $$;
revoke execute on function public.restituer_stock(uuid) from public, anon, authenticated;

-- Changement de statut (remplace la version de 005 : même règles, restitution du stock via restituer_stock)
create or replace function public.maj_statut(p_id uuid, p_statut text) returns void language plpgsql security definer set search_path = public as $$
declare o public.commandes; r text := public.role_courant(); autorise boolean := false;
begin
  if p_statut not in ('attente','confirmee','preparation','livraison','livree','annulee') then raise exception 'Statut invalide'; end if;
  select * into o from public.commandes where id = p_id for update; if not found then raise exception 'Commande introuvable'; end if;
  if r = 'admin' then autorise := true;
  elsif r = 'vendeur' then autorise := public.vendeur_a_ligne(p_id) and o.statut = 'confirmee' and p_statut = 'preparation';
  elsif r = 'livreur' then autorise := o.livreur_id = auth.uid() and p_statut in ('livraison','livree') and o.statut in ('confirmee','preparation','livraison');
  end if;
  if o.client_id = auth.uid() and o.statut = 'attente' and p_statut = 'annulee' then autorise := true; end if;
  if not autorise then raise exception 'Action non autorisée'; end if;
  perform set_config('app.interne', '1', true);
  update public.commandes set statut = p_statut where id = p_id;
  if p_statut = 'livree' and o.statut <> 'livree' then
    update public.paiements set statut = 'paye' where commande_id = p_id and type = 'solde';
    update public.vendeurs v set solde = v.solde + s.net
      from (select vendeur_id, floor(sum(prix * qte) * (1 - public.commission_pct() / 100.0))::int as net from public.lignes_commande where commande_id = p_id group by vendeur_id) s
     where v.id = s.vendeur_id;
  end if;
  if p_statut = 'annulee' and o.statut <> 'annulee' then perform public.restituer_stock(p_id); end if;
  if o.client_id is not null then insert into public.notifications (user_id, titre, texte) values (o.client_id, 'Commande ' || o.ref, 'Statut : ' || p_statut); end if;
end $$;

/* ===== 2. Annulation et modification par le client (avant validation) ===== */
create or replace function public.annuler_commande(p_ref text, p_tel text) returns void language plpgsql security definer set search_path = public as $$
declare o public.commandes;
begin
  select * into o from public.commandes where ref = upper(trim(p_ref))
     and (right(regexp_replace(tel, '\D', '', 'g'), 9) = right(regexp_replace(p_tel, '\D', '', 'g'), 9) or client_id = auth.uid()) for update;
  if not found then raise exception 'Commande introuvable'; end if;
  if o.statut <> 'attente' then raise exception 'Annulation impossible : la commande est déjà validée. Contactez-nous.'; end if;
  perform set_config('app.interne', '1', true);
  update public.commandes set statut = 'annulee' where id = o.id;
  update public.paiements set statut = 'echec', motif_refus = 'Commande annulée' where commande_id = o.id and statut = 'attente';
  perform public.restituer_stock(o.id);
  insert into public.notifications (user_id, titre, texte) select id, 'Commande annulée', o.ref from public.profils where role = 'admin' and statut = 'actif';
end $$;

-- Nom, téléphone et adresse de livraison modifiables tant que la commande est « en attente » ; retourne la référence et le téléphone à jour.
create or replace function public.modifier_commande(p_ref text, p_tel text, p_nom text, p_nouveau_tel text, p_adresse text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.commandes;
begin
  select * into o from public.commandes where ref = upper(trim(p_ref))
     and (right(regexp_replace(tel, '\D', '', 'g'), 9) = right(regexp_replace(p_tel, '\D', '', 'g'), 9) or client_id = auth.uid()) for update;
  if not found then raise exception 'Commande introuvable'; end if;
  if o.statut <> 'attente' then raise exception 'Modification impossible : commande déjà validée'; end if;
  if coalesce(trim(p_nom), '') = '' or coalesce(trim(p_nouveau_tel), '') = '' or coalesce(trim(p_adresse), '') = '' then raise exception 'Nom, téléphone et adresse obligatoires'; end if;
  update public.commandes set nom = trim(p_nom), tel = trim(p_nouveau_tel), adresse = trim(p_adresse) where id = o.id;
  return jsonb_build_object('ref', o.ref, 'tel', trim(p_nouveau_tel));
end $$;

revoke execute on function public.annuler_commande(text, text), public.modifier_commande(text, text, text, text, text) from public;
grant execute on function public.annuler_commande(text, text), public.modifier_commande(text, text, text, text, text) to anon, authenticated;


/* ============================== 009_comptes.sql ============================== */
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


/* ============================== 010_securite.sql ============================== */
-- Pi-Shop V3 · Module 11 : sécurité (migration 010).
-- À exécuter dans Supabase > SQL Editor après 009. Sans danger si relancé.
-- Contenu : limitation des tentatives (suivi, annulation, modification, création de commande), validation côté base,
--           journal d'audit automatique des changements sensibles.

/* ===== 1. Limitation des tentatives ===== */
-- Compteurs par clé (action + adresse IP, ou téléphone). Table fermée : seules les fonctions ci-dessous y accèdent.
create table if not exists public.limites (cle text primary key, n integer not null default 0, debut timestamptz not null default now());
alter table public.limites enable row level security;

-- Adresse IP de l'appelant : en-tête posé par Cloudflare devant Supabase (non modifiable par le client).
create or replace function public.ip_appelant() returns text language sql stable set search_path = public as $$
  select coalesce(nullif(current_setting('request.headers', true)::jsonb ->> 'cf-connecting-ip', ''),
                  nullif(split_part(coalesce(current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for', ''), ',', 1), ''), 'inconnue') $$;

-- Compte ou vérifie les tentatives d'une clé sur une fenêtre de temps ; p_incr = vrai : ajoute une tentative.
create or replace function public.acces(p_cle text, p_max integer, p_secondes integer, p_incr boolean) returns void language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  if p_incr then
    insert into public.limites as l (cle, n, debut) values (p_cle, 1, now())
    on conflict (cle) do update set n = case when l.debut < now() - make_interval(secs => p_secondes) then 1 else l.n + 1 end,
                                    debut = case when l.debut < now() - make_interval(secs => p_secondes) then now() else l.debut end
    returning n into v;
    if random() < 0.02 then delete from public.limites where debut < now() - interval '2 days'; end if;
  else
    select n into v from public.limites where cle = p_cle and debut > now() - make_interval(secs => p_secondes);
  end if;
  if coalesce(v, 0) > (case when p_incr then p_max else p_max - 1 end) then raise exception 'Trop de tentatives : réessayez dans quelques minutes'; end if;
end $$;
revoke execute on function public.acces(text, integer, integer, boolean) from public, anon, authenticated;

-- Recherches de commandes par numéro + téléphone : 30 échecs par 10 minutes et par adresse IP au plus.
create or replace function public.verifier_acces() returns void language sql security definer set search_path = public as $$
  select public.acces('recherche:' || public.ip_appelant(), 30, 600, false) $$;
create or replace function public.echec_acces() returns void language sql security definer set search_path = public as $$
  select public.acces('recherche:' || public.ip_appelant(), 30, 600, true) $$;
revoke execute on function public.verifier_acces(), public.echec_acces() from public, anon, authenticated;

-- Suivi : retourne null si numéro ou téléphone inconnus ; chaque échec compte (sans lever d'erreur, pour que le compteur soit conservé).
create or replace function public.suivi_commande(p_ref text, p_tel text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform public.verifier_acces();
  select to_jsonb(c) || jsonb_build_object(
    'lignes', (select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) from public.lignes_commande l where l.commande_id = c.id),
    'paiements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.paiements x where x.commande_id = c.id),
    'creneau', (select to_jsonb(k) from public.creneaux k where k.id = c.creneau_id),
    'livreur', (select jsonb_build_object('nom', u.nom, 'tel', u.tel) from public.profils u where u.id = c.livreur_id))
    into r from public.commandes c
   where c.ref = upper(trim(p_ref)) and right(regexp_replace(c.tel, '\D', '', 'g'), 9) = right(regexp_replace(p_tel, '\D', '', 'g'), 9);
  if r is null then perform public.echec_acces(); end if;
  return r;
end $$;

-- Annulation, modification et changement de créneau : une commande introuvable retourne {"erreur": …} (compte comme un échec) au lieu de lever une erreur.
drop function if exists public.annuler_commande(text, text);
create or replace function public.annuler_commande(p_ref text, p_tel text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.commandes;
begin
  perform public.verifier_acces();
  select * into o from public.commandes where ref = upper(trim(p_ref))
     and (right(regexp_replace(tel, '\D', '', 'g'), 9) = right(regexp_replace(p_tel, '\D', '', 'g'), 9) or client_id = auth.uid()) for update;
  if not found then perform public.echec_acces(); return jsonb_build_object('erreur', 'Commande introuvable'); end if;
  if o.statut <> 'attente' then raise exception 'Annulation impossible : la commande est déjà validée. Contactez-nous.'; end if;
  perform set_config('app.interne', '1', true);
  update public.commandes set statut = 'annulee' where id = o.id;
  update public.paiements set statut = 'echec', motif_refus = 'Commande annulée' where commande_id = o.id and statut = 'attente';
  perform public.restituer_stock(o.id);
  insert into public.notifications (user_id, titre, texte) select id, 'Commande annulée', o.ref from public.profils where role = 'admin' and statut = 'actif';
  return jsonb_build_object('ref', o.ref);
end $$;

create or replace function public.modifier_commande(p_ref text, p_tel text, p_nom text, p_nouveau_tel text, p_adresse text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.commandes;
begin
  perform public.verifier_acces();
  select * into o from public.commandes where ref = upper(trim(p_ref))
     and (right(regexp_replace(tel, '\D', '', 'g'), 9) = right(regexp_replace(p_tel, '\D', '', 'g'), 9) or client_id = auth.uid()) for update;
  if not found then perform public.echec_acces(); return jsonb_build_object('erreur', 'Commande introuvable'); end if;
  if o.statut <> 'attente' then raise exception 'Modification impossible : commande déjà validée'; end if;
  if coalesce(trim(p_nom), '') = '' or coalesce(trim(p_nouveau_tel), '') = '' or coalesce(trim(p_adresse), '') = '' then raise exception 'Nom, téléphone et adresse obligatoires'; end if;
  update public.commandes set nom = trim(p_nom), tel = trim(p_nouveau_tel), adresse = trim(p_adresse) where id = o.id;
  return jsonb_build_object('ref', o.ref, 'tel', trim(p_nouveau_tel));
end $$;

drop function if exists public.changer_creneau(text, text, date, uuid);
create or replace function public.changer_creneau(p_ref text, p_tel text, p_date date, p_creneau uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.commandes; cr public.creneaux; n integer;
begin
  perform public.verifier_acces();
  select * into o from public.commandes where ref = upper(trim(p_ref))
     and (right(regexp_replace(tel, '\D', '', 'g'), 9) = right(regexp_replace(p_tel, '\D', '', 'g'), 9) or client_id = auth.uid()) for update;
  if not found then perform public.echec_acces(); return jsonb_build_object('erreur', 'Commande introuvable'); end if;
  if o.statut <> 'attente' then raise exception 'Modification impossible : commande déjà validée'; end if;
  select * into cr from public.creneaux where id = p_creneau and actif; if not found then raise exception 'Créneau invalide'; end if;
  if p_date < current_date then raise exception 'Date passée'; end if;
  perform pg_advisory_xact_lock(hashtext(p_date::text || cr.id::text));
  select count(*) into n from public.commandes where date_creneau = p_date and creneau_id = cr.id and statut <> 'annulee' and id <> o.id;
  if n >= cr.max then raise exception 'Ce créneau est complet'; end if;
  update public.commandes set date_creneau = p_date, creneau_id = cr.id where id = o.id;
  return jsonb_build_object('ref', o.ref);
end $$;
revoke execute on function public.suivi_commande(text, text), public.annuler_commande(text, text), public.modifier_commande(text, text, text, text, text), public.changer_creneau(text, text, date, uuid) from public;
grant execute on function public.suivi_commande(text, text), public.annuler_commande(text, text), public.modifier_commande(text, text, text, text, text), public.changer_creneau(text, text, date, uuid) to anon, authenticated;

-- Création de commande : téléphone valide, au plus 40 commandes par heure et par adresse IP, 10 par jour et par téléphone.
-- (Le compteur n'augmente que si la commande est réellement enregistrée : l'insertion et le compteur sont dans la même transaction.)
create or replace function public.limiter_commandes() returns trigger language plpgsql security definer set search_path = public as $$
declare chiffres text := regexp_replace(coalesce(new.tel, ''), '\D', '', 'g');
begin
  if length(chiffres) < 9 or length(chiffres) > 15 then raise exception 'Numéro de téléphone invalide'; end if;
  perform public.acces('commande:' || public.ip_appelant(), 40, 3600, true);
  perform public.acces('commande-tel:' || right(chiffres, 9), 10, 86400, true);
  return new;
end $$;
drop trigger if exists commandes_limite on public.commandes;
create trigger commandes_limite before insert on public.commandes for each row execute function public.limiter_commandes();

/* ===== 2. Validation côté base : longueurs maximales (appliquées aux nouvelles données) ===== */
do $$ declare c record; begin
  for c in select * from (values
    ('produits', 'titre', 150), ('produits', 'description', 5000), ('commandes', 'nom', 100), ('commandes', 'adresse', 500),
    ('profils', 'nom', 100), ('boutiques', 'nom', 100), ('boutiques', 'description', 1000), ('categories', 'nom', 80), ('marques', 'nom', 80), ('lignes_commande', 'note', 500)
  ) as v(t, col, n) loop
    if not exists (select 1 from pg_constraint where conname = c.t || '_' || c.col || '_longueur') then
      execute format('alter table public.%I add constraint %I check (%I is null or char_length(%I) <= %s) not valid', c.t, c.t || '_' || c.col || '_longueur', c.col, c.col, c.n);
    end if;
  end loop;
end $$;

/* ===== 3. Journal d'audit : changements sensibles consignés automatiquement (qui, quoi, quand) ===== */
create or replace function public.audit_sensible() returns trigger language plpgsql security definer set search_path = public as $$
declare d text;
begin
  if tg_table_name = 'profils' then
    if new.role is distinct from old.role or new.statut is distinct from old.statut then d := format('%s : rôle %s → %s, statut %s → %s', new.nom, old.role, new.role, old.statut, new.statut); end if;
  elsif tg_table_name = 'commandes' then
    if new.statut is distinct from old.statut then d := format('%s : %s → %s', new.ref, old.statut, new.statut); end if;
  elsif tg_table_name = 'retraits' then
    if new.statut is distinct from old.statut then d := format('retrait de %s : %s → %s', new.montant, old.statut, new.statut); end if;
  end if;
  if d is not null then insert into public.journal (user_id, action, detail) values (auth.uid(), 'Audit ' || tg_table_name, d); end if;
  return null;
end $$;
create or replace function public.audit_parametres() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into public.journal (user_id, action, detail) values (auth.uid(), 'Audit parametres', new.cle || ' = ' || new.valeur); return null; end $$;
revoke execute on function public.audit_sensible(), public.audit_parametres() from public, anon, authenticated;

drop trigger if exists profils_audit on public.profils;
create trigger profils_audit after update on public.profils for each row execute function public.audit_sensible();
drop trigger if exists commandes_audit on public.commandes;
create trigger commandes_audit after update on public.commandes for each row execute function public.audit_sensible();
drop trigger if exists retraits_audit on public.retraits;
create trigger retraits_audit after update on public.retraits for each row execute function public.audit_sensible();
drop trigger if exists parametres_audit on public.parametres;
create trigger parametres_audit after insert or update on public.parametres for each row execute function public.audit_parametres();


/* ============================== 011_retraits.sql ============================== */
-- Pi-Shop V3 · Module 12 : retraits des vendeurs.
-- À exécuter dans Supabase > SQL Editor après 010. Sans danger si relancé.
-- Contenu : demande de retrait limitée au solde disponible ; paiement ou refus par l'administrateur en une seule opération atomique.

-- Une demande ne peut pas dépasser le solde, moins les demandes déjà en attente.
create or replace function public.verifier_retrait() returns trigger language plpgsql security definer set search_path = public as $$
declare dispo integer;
begin
  select v.solde - coalesce((select sum(montant) from public.retraits where vendeur_id = new.vendeur_id and statut = 'attente'), 0)
    into dispo from public.vendeurs v where v.id = new.vendeur_id;
  if coalesce(dispo, 0) < new.montant then raise exception 'Montant supérieur au solde disponible'; end if;
  return new;
end $$;
drop trigger if exists retraits_verification on public.retraits;
create trigger retraits_verification before insert on public.retraits for each row execute function public.verifier_retrait();
revoke execute on function public.verifier_retrait() from public, anon, authenticated;

-- Paiement (p_ok = vrai) ou refus d'un retrait : solde débité, statut changé et vendeur prévenu ensemble, ou rien du tout.
create or replace function public.traiter_retrait(p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path = public as $$
declare r public.retraits; v public.vendeurs;
begin
  if not public.est_admin() then raise exception 'Action non autorisée'; end if;
  select * into r from public.retraits where id = p_id for update; if not found then raise exception 'Retrait introuvable'; end if;
  if r.statut <> 'attente' then raise exception 'Retrait déjà traité'; end if;
  if p_ok then
    select * into v from public.vendeurs where id = r.vendeur_id for update;
    if v.solde < r.montant then raise exception 'Solde vendeur insuffisant'; end if;
    perform set_config('app.interne', '1', true);
    update public.vendeurs set solde = solde - r.montant where id = v.id;
    update public.retraits set statut = 'paye' where id = r.id;
  else
    update public.retraits set statut = 'refuse' where id = r.id;
  end if;
  insert into public.notifications (user_id, titre, texte) values (r.vendeur_id, case when p_ok then 'Retrait payé' else 'Retrait refusé' end, r.montant || ' FCFA');
end $$;
revoke execute on function public.traiter_retrait(uuid, boolean) from public, anon;
grant execute on function public.traiter_retrait(uuid, boolean) to authenticated;


/* ============================== 012_vendeurs_directs.sql ============================== */
-- Pi-Shop V3 · 012 : les clients paient directement le vendeur. Une commande = un vendeur, aucune commission automatique.
-- À exécuter après 011. Peut être relancé.
alter table public.vendeurs add column if not exists momo text check (char_length(momo) <= 30),
  add column if not exists orange text check (char_length(orange) <= 30),
  add column if not exists message_commande text check (char_length(message_commande) <= 300);

-- Coordonnées de la boutique montrées à l'acheteur (et rien d'autre : ni solde, ni profil).
create or replace function public.contact_vendeur(p_vendeur uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('boutique', v.boutique, 'whatsapp', v.whatsapp, 'momo', v.momo, 'orange', v.orange, 'message', v.message_commande)
    from public.vendeurs v join public.profils p on p.id = v.id where v.id = p_vendeur and p.statut = 'actif' $$;
revoke execute on function public.contact_vendeur(uuid) from public;
grant execute on function public.contact_vendeur(uuid) to anon, authenticated;

create or replace function public.un_seul_vendeur() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.lignes_commande where commande_id = new.commande_id and vendeur_id is distinct from new.vendeur_id) then
    raise exception 'Une commande ne peut concerner qu''une seule boutique';
  end if;
  if new.vendeur_id is not null and not exists (select 1 from public.lignes_commande where commande_id = new.commande_id) then
    insert into public.notifications (user_id, titre, texte) select new.vendeur_id, 'Nouvelle commande', ref from public.commandes where id = new.commande_id;
  end if;
  return new;
end $$;
drop trigger if exists lignes_un_vendeur on public.lignes_commande;
create trigger lignes_un_vendeur before insert on public.lignes_commande for each row execute function public.un_seul_vendeur();

-- Vendeur actif et propriétaire de la commande
create or replace function public.vendeur_de(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.role_courant() = 'vendeur', false) and public.vendeur_a_ligne(cid) $$;

drop policy if exists paiements_vendeur on public.paiements;
create policy paiements_vendeur on public.paiements for select using (public.vendeur_de(commande_id));
drop policy if exists preuves_vendeur on storage.objects;
create policy preuves_vendeur on storage.objects for select to authenticated using (bucket_id = 'preuves'
  and exists (select 1 from public.paiements p where p.preuve = objects.name and public.vendeur_de(p.commande_id)));

create or replace function public.prevenir_vendeur_preuve() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, titre, texte)
    select distinct l.vendeur_id, 'Preuve de paiement reçue', c.ref from public.lignes_commande l join public.commandes c on c.id = l.commande_id
     where l.commande_id = new.commande_id and l.vendeur_id is not null;
  return new;
end $$;
drop trigger if exists paiements_preuve_vendeur on public.paiements;
create trigger paiements_preuve_vendeur after update of preuve on public.paiements for each row
  when (new.preuve is distinct from old.preuve) execute function public.prevenir_vendeur_preuve();

-- Le vendeur confirme l'acompte reçu sur son compte ; plus aucun crédit de solde à la livraison.
do $m$
declare d text;
begin
  d := pg_get_functiondef('public.valider_paiement(uuid,boolean,text)'::regprocedure);
  d := replace(d, 'if not public.est_admin() then', 'if not (public.est_admin() or public.vendeur_de((select commande_id from public.paiements where id = p_id))) then');
  if position('public.vendeur_de' in d) = 0 then raise exception 'valider_paiement inattendue'; end if;
  execute d;
  d := pg_get_functiondef('public.maj_statut(uuid,text)'::regprocedure);
  d := replace(d, $a$o.statut = 'confirmee' and p_statut = 'preparation';$a$, $b$((o.statut = 'attente' and p_statut = 'confirmee') or (o.statut = 'confirmee' and p_statut = 'preparation'));$b$);
  d := regexp_replace(d, 'update public\.vendeurs v set solde.*?where v\.id = s\.vendeur_id;', '');
  if d ~ 'set solde' or position($c$p_statut = 'confirmee') or$c$ in d) = 0 then raise exception 'maj_statut inattendue'; end if;
  execute d;
end $m$;

-- Pi-Shop n'encaisse plus : plus de demandes de retrait.
drop policy if exists retraits_ins on public.retraits;


/* ============================== seed.sql ============================== */
-- Données initiales : catégories, zones de livraison, créneaux (6 commandes max chacun). Relançable sans doublons.
insert into public.categories (nom, slug) values ('Mode & Vêtements','mode'), ('Chaussures','chaussures'), ('Électronique & Accessoires','electronique') on conflict (slug) do nothing;
insert into public.zones (libelle, frais) select v.l, v.f from (values ('Yaoundé - Centre',1000), ('Yaoundé - Marché Central',1000), ('Yaoundé - Mokolo',1000), ('Yaoundé - Bastos',1500)) as v(l, f) where not exists (select 1 from public.zones z where z.libelle = v.l);
insert into public.creneaux (libelle, debut, fin, max) select v.l, v.d, v.f, 6 from (values ('08:00 – 10:00','08:00','10:00'), ('10:00 – 12:00','10:00','12:00'), ('12:00 – 14:00','12:00','14:00'), ('14:00 – 16:00','14:00','16:00'), ('16:00 – 18:00','16:00','18:00')) as v(l, d, f) where not exists (select 1 from public.creneaux c where c.libelle = v.l);

-- Créer le premier administrateur : inscrivez-vous (compte client), puis exécutez (remplacez l'e-mail) :
-- update public.profils set role='admin', statut='actif' where email='votre@email.com';
-- insert into public.administrateurs (id) select id from public.profils where email='votre@email.com' on conflict do nothing;
