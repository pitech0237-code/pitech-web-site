-- ATTENTION : supprime (données comprises) les tables de l'ANCIEN schéma anglais (profiles, products, orders...)
-- et celles de Pi-Shop V2 déjà créées. A exécuter UNE fois sur un projet de test, avant 001_schema.sql.
-- Vos comptes de connexion (auth.users) sont conservés.
drop trigger if exists on_auth_user_created on auth.users;
drop view if exists public.dashboard_statistics, public.admin_dashboard, public.admin_dashboard_summary cascade;
drop table if exists public.coupon_usage, public.coupons, public.commissions, public.wallet_transactions, public.seller_wallets, public.wishlists, public.audit_logs, public.whatsapp_orders, public.favorites, public.payments, public.order_items, public.orders, public.delivery_agents, public.delivery_slots, public.addresses, public.products, public.profiles cascade;
drop table if exists public.notifications, public.categories cascade;   -- mêmes noms dans les deux schémas
drop table if exists public.journal, public.retraits, public.adresses, public.favoris, public.messages, public.paiements, public.lignes_commande, public.commandes, public.produits, public.creneaux, public.zones, public.administrateurs, public.livreurs, public.vendeurs, public.clients, public.profils cascade;
drop sequence if exists public.order_number_seq, public.seq_commande;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array['update_updated_at_column','handle_new_user','decrease_product_stock','update_order_total','generate_order_number','calculate_payment_split','check_delivery_slot_limit','update_payment_status','calculate_order_payment','manage_delivery_slot','update_order_payment_status','notify_new_order','assign_delivery_agent','notify_delivery_agent','complete_order_when_paid','log_order_activity','release_delivery_slot','set_updated_at','notify_order_status_change','update_timestamp','role_courant','est_admin','acteur_commande','vendeur_a_ligne','nouvel_utilisateur','protege_profil','protege_solde','charge_creneaux','creer_commande','suivi_commande','changer_creneau','maj_statut'])
  loop execute 'drop function if exists ' || f.sig || ' cascade'; end loop;
end $$;
drop policy if exists "Public read products" on storage.objects;
drop policy if exists "Public read categories" on storage.objects;
drop policy if exists "Public read banners" on storage.objects;
drop policy if exists "Public read avatars" on storage.objects;
drop policy if exists "Authenticated upload" on storage.objects;
drop policy if exists produits_lecture on storage.objects;
drop policy if exists produits_envoi on storage.objects;
drop policy if exists produits_suppression on storage.objects;
