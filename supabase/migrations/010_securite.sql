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
