-- Approved commercial pricing: single 1,199 / Signature Duo 2,249 / Signature Trio 3,249.
-- NEVER runs at startup. Run by hand after approval: node server/db/release/activate.mjs --confirm
UPDATE products SET price = 119900, updated_at = NOW()
WHERE price = 149900 AND slug IN ('dark-monsoon','royal-zafran-rose','golden-ritual','golden-leaf','crystal-bloom','flora-silk');

UPDATE offers SET title = 'Signature Duo', description = 'Any 2 different fragrances', combo_price = 224900,
  allow_duplicates = 0, promo_message = '', starts_at = NULL, ends_at = NULL, active = 1, updated_at = NOW()
WHERE type = 'combo' AND title = 'Pick Any 2' AND pick_count = 2;

UPDATE offers SET title = 'Signature Trio', description = 'Any 3 different fragrances', combo_price = 324900,
  allow_duplicates = 0, promo_message = '', starts_at = NULL, ends_at = NULL, active = 1, updated_at = NOW()
WHERE type = 'combo' AND title = 'Pick Any 3' AND pick_count = 3;
