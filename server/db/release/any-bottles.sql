-- Signature Duo and Trio count bottles: the same fragrance may be used more than once. Prices stay as they are.
-- NEVER runs at startup. Run by hand: node server/db/release/activate.mjs any-bottles --confirm
UPDATE offers SET allow_duplicates = 1, description = 'Any 2 perfumes', updated_at = NOW()
WHERE type = 'combo' AND title = 'Signature Duo' AND pick_count = 2 AND combo_price = 224900;

UPDATE offers SET allow_duplicates = 1, description = 'Any 3 perfumes', updated_at = NOW()
WHERE type = 'combo' AND title = 'Signature Trio' AND pick_count = 3 AND combo_price = 324900;
