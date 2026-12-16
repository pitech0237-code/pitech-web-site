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
