-- Product knowledge base: a two-level category taxonomy and products with a
-- normalised nutrient feature vector, ready for similarity search and ML.
-- Grows with every barcode scan (server route, service role); readable by all.

create table if not exists public.product_categories (
  id        serial primary key,
  slug      text not null unique,
  parent_id int references public.product_categories(id) on delete cascade,
  name_sr   text not null,
  name_en   text not null,
  off_tag   text,                       -- matching Open Food Facts category tag
  level     smallint not null default 0 -- 0 = top category, 1 = subcategory
);
create index if not exists product_categories_off_tag on public.product_categories(off_tag);

create table if not exists public.products (
  barcode         text primary key check (barcode ~ '^[0-9]{6,14}$'),
  name            text not null,
  brand           text,
  category_id     int references public.product_categories(id) on delete set null,
  off_category    text,
  categories_tags text[] not null default '{}',
  countries       text[] not null default '{}',
  nutrition       jsonb not null default '{}'::jsonb,  -- per 100 g
  nutriscore      char(1) check (nutriscore in ('a','b','c','d','e')),
  nova            smallint check (nova between 1 and 4),
  ingredients     text,
  allergens       text[] not null default '{}',
  additives       text[] not null default '{}',
  image_url       text,
  -- [kcal/900, fat/100, sat/100, carbs/100, sugar/100, fibre/100, protein/100, salt/10]
  features        real[],
  source          text not null default 'seed' check (source in ('seed','scan')),
  scan_count      int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists products_category on public.products(category_id);
create index if not exists products_name on public.products using gin (to_tsvector('simple', name));

alter table public.product_categories enable row level security;
alter table public.products enable row level security;
drop policy if exists "categories readable" on public.product_categories;
create policy "categories readable" on public.product_categories for select using (true);
drop policy if exists "products readable" on public.products;
create policy "products readable" on public.products for select using (true);
grant select on public.product_categories, public.products to anon, authenticated;

-- Taxonomy (top level, then subcategories).
insert into public.product_categories (slug, name_sr, name_en, level) values
  ('dairy','Mlečni proizvodi','Dairy',0),
  ('bakery','Hleb, žitarice i testenine','Bread, cereals & pasta',0),
  ('sweets','Slatkiši i grickalice','Sweets & snacks',0),
  ('drinks','Pića','Drinks',0),
  ('meat-fish','Meso i riba','Meat & fish',0),
  ('fruit-veg','Voće, povrće i orašasto','Fruit, vegetables & nuts',0),
  ('meals','Gotova jela i sosovi','Ready meals & sauces',0),
  ('oils','Ulja i masti','Oils & fats',0),
  ('kids','Za bebe i decu','Baby & kids',0),
  ('plant','Biljne alternative','Plant-based',0)
on conflict (slug) do nothing;

insert into public.product_categories (slug, parent_id, name_sr, name_en, off_tag, level)
select v.slug, p.id, v.name_sr, v.name_en, v.off_tag, 1
from (values
  ('yogurts','dairy','Jogurti','Yogurts','en:yogurts'),
  ('cheeses','dairy','Sirevi','Cheeses','en:cheeses'),
  ('milks','dairy','Mleko','Milk','en:milks'),
  ('butters','dairy','Puter','Butter','en:butters'),
  ('dairy-desserts','dairy','Mlečni deserti','Dairy desserts','en:dairy-desserts'),
  ('breads','bakery','Hleb','Bread','en:breads'),
  ('breakfast-cereals','bakery','Žitarice za doručak','Breakfast cereals','en:breakfast-cereals'),
  ('pastas','bakery','Testenine','Pasta','en:pastas'),
  ('rices','bakery','Pirinač','Rice','en:rices'),
  ('biscuits','bakery','Keks','Biscuits','en:biscuits'),
  ('chocolates','sweets','Čokolade','Chocolate','en:chocolates'),
  ('candies','sweets','Bombone','Candy','en:candies'),
  ('crisps','sweets','Čips','Crisps','en:crisps'),
  ('crackers','sweets','Krekeri','Crackers','en:crackers'),
  ('sweet-spreads','sweets','Slatki namazi','Sweet spreads','en:sweet-spreads'),
  ('fruit-juices','drinks','Voćni sokovi','Fruit juices','en:fruit-juices'),
  ('sodas','drinks','Gazirana pića','Soft drinks','en:sodas'),
  ('waters','drinks','Voda','Water','en:waters'),
  ('coffees','drinks','Kafa','Coffee','en:coffees'),
  ('energy-drinks','drinks','Energetska pića','Energy drinks','en:energy-drinks'),
  ('sausages','meat-fish','Kobasice','Sausages','en:sausages'),
  ('hams','meat-fish','Šunka','Ham','en:hams'),
  ('canned-fishes','meat-fish','Riba u konzervi','Canned fish','en:canned-fishes'),
  ('poultries','meat-fish','Piletina i ćuretina','Poultry','en:poultries'),
  ('canned-vegetables','fruit-veg','Povrće u konzervi','Canned vegetables','en:canned-vegetables'),
  ('frozen-vegetables','fruit-veg','Smrznuto povrće','Frozen vegetables','en:frozen-vegetables'),
  ('dried-fruits','fruit-veg','Suvo voće','Dried fruit','en:dried-fruits'),
  ('nuts','fruit-veg','Orašasti plodovi','Nuts','en:nuts'),
  ('soups','meals','Supe','Soups','en:soups'),
  ('sauces','meals','Sosovi','Sauces','en:sauces'),
  ('pizzas','meals','Pice','Pizza','en:pizzas'),
  ('ready-meals','meals','Gotova jela','Ready meals','en:meals'),
  ('olive-oils','oils','Maslinovo ulje','Olive oil','en:olive-oils'),
  ('vegetable-oils','oils','Biljna ulja','Vegetable oils','en:vegetable-oils'),
  ('margarines','oils','Margarin','Margarine','en:margarines'),
  ('baby-foods','kids','Hrana za bebe','Baby food','en:baby-foods'),
  ('plant-milks','plant','Biljna mleka','Plant milks','en:plant-based-milk-alternatives'),
  ('tofu','plant','Tofu','Tofu','en:tofu')
) as v(slug, parent, name_sr, name_en, off_tag)
join public.product_categories p on p.slug = v.parent
on conflict (slug) do nothing;
