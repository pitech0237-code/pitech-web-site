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
