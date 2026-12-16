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
