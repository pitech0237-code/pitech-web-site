-- Données initiales : catégories, zones de livraison, créneaux (6 commandes max chacun). Relançable sans doublons.
insert into public.categories (nom, slug) values ('Mode & Vêtements','mode'), ('Chaussures','chaussures'), ('Électronique & Accessoires','electronique') on conflict (slug) do nothing;
insert into public.zones (libelle, frais) select v.l, v.f from (values ('Yaoundé - Centre',1000), ('Yaoundé - Marché Central',1000), ('Yaoundé - Mokolo',1000), ('Yaoundé - Bastos',1500)) as v(l, f) where not exists (select 1 from public.zones z where z.libelle = v.l);
insert into public.creneaux (libelle, debut, fin, max) select v.l, v.d, v.f, 6 from (values ('08:00 – 10:00','08:00','10:00'), ('10:00 – 12:00','10:00','12:00'), ('12:00 – 14:00','12:00','14:00'), ('14:00 – 16:00','14:00','16:00'), ('16:00 – 18:00','16:00','18:00')) as v(l, d, f) where not exists (select 1 from public.creneaux c where c.libelle = v.l);

-- Créer le premier administrateur : inscrivez-vous (compte client), puis exécutez (remplacez l'e-mail) :
-- update public.profils set role='admin', statut='actif' where email='votre@email.com';
-- insert into public.administrateurs (id) select id from public.profils where email='votre@email.com' on conflict do nothing;
