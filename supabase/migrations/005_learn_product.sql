-- Upsert one product and count the scan. Called by the server (service role)
-- after every barcode scan, and by the seeder. Not callable from the browser.
create or replace function public.learn_product(p jsonb, is_scan boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cat int;
begin
  select pc.id into cat
  from public.product_categories pc
  where pc.level = 1 and pc.off_tag = any (array(select jsonb_array_elements_text(coalesce(p->'categories_tags','[]'::jsonb))))
  order by array_position(array(select jsonb_array_elements_text(p->'categories_tags')), pc.off_tag) desc
  limit 1;

  insert into public.products as t (barcode, name, brand, category_id, off_category, categories_tags, countries, nutrition,
    nutriscore, nova, ingredients, allergens, additives, image_url, features, source, scan_count)
  values (
    p->>'barcode', p->>'name', p->>'brand', cat, p->>'off_category',
    array(select jsonb_array_elements_text(coalesce(p->'categories_tags','[]'::jsonb))),
    array(select jsonb_array_elements_text(coalesce(p->'countries','[]'::jsonb))),
    coalesce(p->'nutrition','{}'::jsonb),
    nullif(p->>'nutriscore',''), (p->>'nova')::smallint, p->>'ingredients',
    array(select jsonb_array_elements_text(coalesce(p->'allergens','[]'::jsonb))),
    array(select jsonb_array_elements_text(coalesce(p->'additives','[]'::jsonb))),
    p->>'image_url',
    array(select (x)::real from jsonb_array_elements_text(coalesce(p->'features','[]'::jsonb)) x),
    case when is_scan then 'scan' else 'seed' end,
    case when is_scan then 1 else 0 end
  )
  on conflict (barcode) do update set
    name = excluded.name, brand = excluded.brand, category_id = coalesce(excluded.category_id, t.category_id),
    off_category = excluded.off_category, categories_tags = excluded.categories_tags, countries = excluded.countries,
    nutrition = excluded.nutrition, nutriscore = excluded.nutriscore, nova = excluded.nova,
    ingredients = excluded.ingredients, allergens = excluded.allergens, additives = excluded.additives,
    image_url = excluded.image_url, features = excluded.features,
    scan_count = t.scan_count + case when is_scan then 1 else 0 end,
    updated_at = now();
end $$;

revoke all on function public.learn_product(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.learn_product(jsonb, boolean) to service_role;
