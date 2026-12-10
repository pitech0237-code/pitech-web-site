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
