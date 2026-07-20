-- Nutri-Score 2023 (Santé publique France) computed from per-100g/ml nutrition on retailer_catalog_nutrition.
-- Algorithm aligned with Open Food Facts ProductOpener::Nutriscore (general foods + beverages; FVL% defaults to 0).

-- Count thresholds strictly exceeded (value > t), except ratio uses >=
CREATE OR REPLACE FUNCTION public.ns2023_points_gt(val numeric, thresholds numeric[])
RETURNS integer
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT coalesce(
    (
      SELECT count(*)::integer
      FROM unnest(thresholds) AS t(x)
      WHERE coalesce(val, 0) > x
    ),
    0
  );
$$;

CREATE OR REPLACE FUNCTION public.ns2023_points_gte(val numeric, thresholds numeric[])
RETURNS integer
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT coalesce(
    (
      SELECT count(*)::integer
      FROM unnest(thresholds) AS t(x)
      WHERE coalesce(val, 0) >= x
    ),
    0
  );
$$;

-- Threshold arrays from Open Food Facts Nutriscore.pm (2023)
CREATE OR REPLACE FUNCTION public.compute_nutriscore_2023(
  p_energy_kj numeric,
  p_sugars_g numeric,
  p_saturated_fat_g numeric,
  p_salt_g numeric,
  p_fiber_g numeric,
  p_proteins_g numeric,
  p_fruits_veg_legumes_pct numeric,
  p_is_beverage boolean,
  p_is_water boolean,
  p_is_fat_oil_nuts_seeds boolean,
  p_total_fat_g numeric,
  OUT p_score integer,
  OUT p_grade text
)
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
AS $$
DECLARE
  e numeric;
  sg numeric;
  sfg numeric;
  slt numeric;
  fg numeric;
  pg numeric;
  fvl numeric;
  tf numeric;
  energy_pts integer;
  sugars_pts integer;
  sat_pts integer;
  salt_pts integer;
  fvl_pts integer;
  fiber_pts integer;
  protein_pts integer;
  neg integer;
  pos integer;
  score integer;
  count_proteins boolean;
  energy_arr numeric[];
  sugars_arr numeric[];
  sat_arr numeric[];
  salt_arr numeric[];
  fvl_arr numeric[];
  fiber_arr numeric[];
  protein_arr numeric[];
  energy_from_sat numeric;
  sat_ratio numeric;
BEGIN
  e := coalesce(p_energy_kj, 0);
  sg := coalesce(p_sugars_g, 0);
  sfg := coalesce(p_saturated_fat_g, 0);
  slt := coalesce(p_salt_g, 0);
  fg := coalesce(p_fiber_g, 0);
  pg := coalesce(p_proteins_g, 0);
  fvl := coalesce(p_fruits_veg_legumes_pct, 0);
  tf := coalesce(p_total_fat_g, 0);

  IF p_is_water THEN
    p_score := 0;
    p_grade := 'a';
    RETURN;
  END IF;

  -- Sugars (beverage vs general thresholds)
  IF p_is_beverage THEN
    sugars_arr := ARRAY[
      0.5, 2, 3.5, 5, 6, 7, 8, 9, 10, 11
    ]::numeric[];
  ELSE
    sugars_arr := ARRAY[
      3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51
    ]::numeric[];
  END IF;
  sugars_pts := public.ns2023_points_gt(sg, sugars_arr);

  -- Energy + saturated dimension (fats/oils/nuts/seeds use different metrics)
  IF p_is_fat_oil_nuts_seeds AND tf > 0 THEN
    energy_from_sat := sfg * 37;
    energy_arr := ARRAY[
      120, 240, 360, 480, 600, 720, 840, 960, 1080, 1200
    ]::numeric[];
    energy_pts := public.ns2023_points_gt(energy_from_sat, energy_arr);
    sat_ratio := (sfg / tf) * 100;
    sat_arr := ARRAY[10, 16, 22, 28, 34, 40, 46, 52, 58, 64]::numeric[];
    sat_pts := public.ns2023_points_gte(sat_ratio, sat_arr);
  ELSE
    IF p_is_beverage THEN
      energy_arr := ARRAY[
        30, 90, 150, 210, 240, 270, 300, 330, 360, 390
      ]::numeric[];
    ELSE
      energy_arr := ARRAY[
        335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350
      ]::numeric[];
    END IF;
    energy_pts := public.ns2023_points_gt(e, energy_arr);
    sat_arr := ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]::numeric[];
    sat_pts := public.ns2023_points_gt(sfg, sat_arr);
  END IF;

  salt_arr := ARRAY[
    0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2,
    2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4
  ]::numeric[];
  salt_pts := public.ns2023_points_gt(slt, salt_arr);

  neg := energy_pts + sugars_pts + sat_pts + salt_pts;

  -- Positive points (FVL, fiber, optional protein)
  IF p_is_beverage THEN
    fvl_arr := ARRAY[40, 40, 60, 60, 80, 80]::numeric[];
  ELSE
    fvl_arr := ARRAY[40, 60, 80, 80, 80]::numeric[];
  END IF;
  fvl_pts := public.ns2023_points_gt(fvl, fvl_arr);

  fiber_arr := ARRAY[3.0, 4.1, 5.2, 6.3, 7.4]::numeric[];
  fiber_pts := public.ns2023_points_gt(fg, fiber_arr);

  IF p_is_beverage THEN
    protein_arr := ARRAY[1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0]::numeric[];
  ELSE
    protein_arr := ARRAY[2.4, 4.8, 7.2, 9.6, 12, 14, 17]::numeric[];
  END IF;
  protein_pts := public.ns2023_points_gt(pg, protein_arr);

  count_proteins := false;
  IF p_is_beverage THEN
    count_proteins := true;
  ELSIF p_is_fat_oil_nuts_seeds THEN
    IF neg < 7 THEN
      count_proteins := true;
    END IF;
  ELSE
    IF neg < 11 THEN
      count_proteins := true;
    END IF;
  END IF;

  pos := fvl_pts + fiber_pts;
  IF count_proteins THEN
    pos := pos + protein_pts;
  END IF;

  score := neg - pos;
  p_score := score;

  -- Letter grade (ProductOpener::Nutriscore compute_nutriscore_grade_2023)
  IF p_is_beverage THEN
    IF score <= 2 THEN
      p_grade := 'b';
    ELSIF score <= 6 THEN
      p_grade := 'c';
    ELSIF score <= 9 THEN
      p_grade := 'd';
    ELSE
      p_grade := 'e';
    END IF;
  ELSIF p_is_fat_oil_nuts_seeds THEN
    IF score <= -6 THEN
      p_grade := 'a';
    ELSIF score <= 2 THEN
      p_grade := 'b';
    ELSIF score <= 10 THEN
      p_grade := 'c';
    ELSIF score <= 18 THEN
      p_grade := 'd';
    ELSE
      p_grade := 'e';
    END IF;
  ELSE
    IF score <= 0 THEN
      p_grade := 'a';
    ELSIF score <= 2 THEN
      p_grade := 'b';
    ELSIF score <= 10 THEN
      p_grade := 'c';
    ELSIF score <= 18 THEN
      p_grade := 'd';
    ELSE
      p_grade := 'e';
    END IF;
  END IF;
END;
$$;

COMMENT ON FUNCTION public.compute_nutriscore_2023 IS
  'Nutri-Score 2023 score and grade from per-100g/ml label values (general food or beverage). FVL%% defaults to 0 when unknown.';

ALTER TABLE public.retailer_catalog_nutrition
  ADD COLUMN IF NOT EXISTS nutriscore_score integer,
  ADD COLUMN IF NOT EXISTS nutriscore_grade text;

COMMENT ON COLUMN public.retailer_catalog_nutrition.nutriscore_score IS
  'Nutri-Score 2023 numeric score (negative_points - positive_points).';
COMMENT ON COLUMN public.retailer_catalog_nutrition.nutriscore_grade IS
  'Nutri-Score 2023 letter a–e (lowercase), computed from nutrition snapshot.';

CREATE OR REPLACE FUNCTION public.trg_retailer_catalog_nutrition_nutriscore()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_is_bev boolean;
  v_score integer;
  v_grade text;
BEGIN
  v_is_bev := lower(coalesce(NEW.nutrition_basis, '')) LIKE '%ml%';

  SELECT *
  INTO v_score, v_grade
  FROM public.compute_nutriscore_2023(
    NEW.energy_kj,
    NEW.sugar,
    NEW.saturated_fat,
    NEW.salt,
    NEW.fiber,
    NEW.protein,
    0::numeric,
    v_is_bev,
    false,
    false,
    NEW.fat
  );

  NEW.nutriscore_score := v_score;
  NEW.nutriscore_grade := v_grade;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_retailer_catalog_nutrition_nutriscore
  ON public.retailer_catalog_nutrition;

CREATE TRIGGER trg_retailer_catalog_nutrition_nutriscore
  BEFORE INSERT OR UPDATE OF
    energy_kj,
    energy_kcal,
    fat,
    saturated_fat,
    carbs,
    sugar,
    fiber,
    protein,
    salt,
    nutrition_basis
  ON public.retailer_catalog_nutrition
  FOR EACH ROW
  EXECUTE PROCEDURE public.trg_retailer_catalog_nutrition_nutriscore();

-- Backfill existing rows
UPDATE public.retailer_catalog_nutrition
SET nutrition_basis = nutrition_basis;
