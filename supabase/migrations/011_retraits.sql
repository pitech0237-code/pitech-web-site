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
