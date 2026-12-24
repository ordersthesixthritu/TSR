-- The six perfumes sold at 1,499 until 2026-12-24 and at 1,199 since. Selling prices are not touched.
-- NEVER runs at startup. Run by hand: node server/db/release/activate.mjs original-price --confirm
UPDATE products SET original_price = 149900, updated_at = NOW()
WHERE original_price IS NULL AND price = 119900
  AND slug IN ('dark-monsoon', 'royal-zafran-rose', 'golden-ritual', 'golden-leaf', 'crystal-bloom', 'flora-silk');
