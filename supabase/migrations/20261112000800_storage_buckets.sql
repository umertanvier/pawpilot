-- PawPilot · Migration 0008 · Private storage buckets
-- Plain English: folders for files. ALL are private. Phones and browsers never read or write
-- these folders directly — the server checks permission first and then hands out a link
-- that expires within minutes (signed URL). That is why there are deliberately NO
-- storage policies for signed-in users here: default = deny.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('pet-documents', 'pet-documents', false, 20971520,  array['application/pdf', 'image/jpeg', 'image/png']),
  ('pet-photos',    'pet-photos',    false, 10485760,  array['image/jpeg', 'image/png']),
  ('avatars',       'avatars',       false, 5242880,   array['image/jpeg', 'image/png']),
  ('task-photos',   'task-photos',   false, 10485760,  array['image/jpeg', 'image/png']),
  ('reports',       'reports',       false, 104857600, array['application/pdf', 'text/csv', 'application/zip']),
  ('support',       'support',       false, 10485760,  array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
