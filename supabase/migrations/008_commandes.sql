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
