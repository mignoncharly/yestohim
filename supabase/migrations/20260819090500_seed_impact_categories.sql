-- ===========================================================================
-- Impact category seed.
--
-- Slugs only — no human labels. Each slug is rendered through the translation
-- key `taxonomy.impactCategory.<slug>`, which exists in de, fr and en and is
-- verified by tests/unit/i18n.test.ts.
--
-- Idempotent: safe to re-run against any environment.
-- ===========================================================================

insert into public.impact_categories (slug, sort_order) values
  ('education',        10),
  ('community',        20),
  ('environment',      30),
  ('mentoring',        40),
  ('family',           50),
  ('elderly',          60),
  ('children',         70),
  ('integration',      80),
  ('faith_community',  90),
  ('health',          100),
  ('knowledge',       110),
  ('digital_inclusion', 120),
  ('open_knowledge',  130),
  ('local_life',      140)
on conflict (slug) do update
set sort_order = excluded.sort_order,
    is_active = true;
