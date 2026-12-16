-- Photos produits : bucket public en lecture, envoi réservé aux vendeurs (dossier = leur identifiant). Relançable sans erreur.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produits', 'produits', true, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
drop policy if exists produits_lecture on storage.objects;
drop policy if exists produits_envoi on storage.objects;
drop policy if exists produits_suppression on storage.objects;
create policy produits_lecture on storage.objects for select using (bucket_id = 'produits');
create policy produits_envoi on storage.objects for insert to authenticated with check (bucket_id = 'produits' and (storage.foldername(name))[1] = auth.uid()::text and public.role_courant() = 'vendeur');
create policy produits_suppression on storage.objects for delete to authenticated using (bucket_id = 'produits' and (storage.foldername(name))[1] = auth.uid()::text);
