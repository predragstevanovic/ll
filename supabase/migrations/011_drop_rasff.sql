-- LabelLens — 011_drop_rasff.sql
-- The daily RASFF import was removed: recalls come only from analysts.
delete from public.recalls where source = 'rasff';
alter table public.recalls drop constraint if exists recalls_source_check;
alter table public.recalls add constraint recalls_source_check check (source = 'manual');
