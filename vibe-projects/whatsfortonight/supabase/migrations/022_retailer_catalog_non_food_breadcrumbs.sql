-- Aldi HU storefront: breadcrumb labels that imply non-grocery (cleaning, HABA, pet non-human food, etc.)
-- Used to set retailer_catalog_products.grocery_kind = 'non_food' when ANY crumb matches.
-- Does NOT include pack-count / promo crumbs (e.g. "10 db-os") — those can appear next to real food.

CREATE TABLE IF NOT EXISTS public.retailer_catalog_non_food_breadcrumb_labels (
  label TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'aldi_hu_distinct_2026',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.retailer_catalog_non_food_breadcrumb_labels IS
  'Exact breadcrumb strings (from breadcrumbs_json arrays) that mark a SKU as non_food for recipe/shopping.';

INSERT INTO public.retailer_catalog_non_food_breadcrumb_labels (label) VALUES
  ('Ablaktisztító'),
  ('Ajakápolás'),
  ('Alutálcás'),
  ('Arcápolás'),
  ('Baba törlőkendő'),
  ('Balzsam, pakolás'),
  ('Borotva, borotvapenge'),
  ('Borotválkozás utáni arcápoló'),
  ('Darabos szappan'),
  ('Egyéb háztartási cikkek'),
  ('Egyéb takarítóeszköz'),
  ('Egyéb állatok eledelei'),
  ('Felszerelés'),
  ('Fogkefe'),
  ('Fogkrém'),
  ('Férfi dezodor, stift'),
  ('Férfi sampon'),
  ('Férfi tusfürdő'),
  ('Fürdőszobai tisztítószerek'),
  ('Gumikesztyű'),
  ('Gyermek sampon'),
  ('Gépi mosogatáshoz'),
  ('Hajformázók'),
  ('Háztartási csomagolók'),
  ('Illóolajok és gyertyák'),
  ('Jutalomfalatok'),
  ('Konyhai papíráru'),
  ('Konyhai tisztítószerek'),
  ('Kéz- és lábápolás'),
  ('Kézi Mosogatás'),
  ('Középső sor'),
  ('Lefolyótisztító szer'),
  ('Légfrissítő'),
  ('Mosószer'),
  ('Mosószer- kapszula'),
  ('Női dezodor, stift'),
  ('Női parfüm'),
  ('Női sampon, szárazsampon'),
  ('Női szőrtelenítés'),
  ('Női és családi tusfürdő'),
  ('Papírzsebkendő'),
  ('Pelenka'),
  ('Rovar- és növényirtó'),
  ('Rágógumi'),
  ('Sebtapaszok, gézlapok'),
  ('Szappan, kézfertőtlenítő'),
  ('Szemeteszsák'),
  ('Szivacs, törlőkendő'),
  ('Szájvíz'),
  ('Száraztáp'),
  ('Tampon'),
  ('Testápolás'),
  ('Tisztasági betét, intim betét'),
  ('Toalett papír'),
  ('Törlőkendők'),
  ('Vattakorong, fültisztító pálcika'),
  ('Vitaminok, kiegészítők'),
  ('WC-tisztító szer'),
  ('Általános tisztítószer'),
  ('Öblítő')
ON CONFLICT (label) DO NOTHING;

CREATE OR REPLACE FUNCTION public.retailer_catalog_breadcrumbs_include_non_food(p_breadcrumbs jsonb)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(COALESCE(p_breadcrumbs, '[]'::jsonb)) AS e(txt)
    INNER JOIN public.retailer_catalog_non_food_breadcrumb_labels n
      ON trim(e.txt) = n.label
  );
$$;

COMMENT ON FUNCTION public.retailer_catalog_breadcrumbs_include_non_food(jsonb) IS
  'True when any breadcrumb element matches retailer_catalog_non_food_breadcrumb_labels.';

UPDATE public.retailer_catalog_products p
SET grocery_kind = 'non_food',
    grocery_kind_at = NOW()
WHERE public.retailer_catalog_breadcrumbs_include_non_food(COALESCE(p.breadcrumbs_json::jsonb, '[]'::jsonb))
  AND p.grocery_kind IS DISTINCT FROM 'non_food';
