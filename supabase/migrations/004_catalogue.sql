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
