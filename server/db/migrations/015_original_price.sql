-- The price a product sold for before its current one (paise, GST included). Empty = nothing is shown.
-- Display only: checkout, combos and coupons never read it. Additive, so older code keeps working.

ALTER TABLE products ADD COLUMN IF NOT EXISTS original_price INTEGER;
