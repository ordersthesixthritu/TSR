// The only place an order is priced. Imported by the server, and copied verbatim into dist/app.js by
// dev/build.mjs so the bag shows the same figure. All amounts are whole paise.

// Bottles that can fill a combo, dearest first. When the offer allows it (Signature Duo and Trio do), every
// bottle counts, whether the fragrances are the same or different.
export function comboPool(offer, lines) {
  const ok = offer.eligible_products || [];
  return lines
    .filter(l => !ok.length || ok.includes(l.slug))
    .flatMap(l => Array(offer.allow_duplicates ? l.qty : 1).fill(l))
    .sort((a, b) => b.unit - a.unit);
}

// lines: [{ slug, qty, unit }]   offers: active combo rows
// coupon: { type, amount, max, min, eligible, excluded, comboMode } or null
// One combo per order. The customer always gets whichever permitted combination saves most.
export function priceOrder({ lines, offers = [], coupon = null }) {
  const sum = list => list.reduce((n, l) => n + l.unit * l.qty, 0);
  const couponOn = list => {
    const base = sum(list);
    if (!coupon || base <= 0 || base < (coupon.min || 0)) return 0;
    const fits = l => !(coupon.eligible || []).length || coupon.eligible.includes(l.slug);
    const target = sum(list.filter(l => fits(l) && !(coupon.excluded || []).includes(l.slug)));
    let value = coupon.amount;
    if (coupon.type === 'percentage') {
      value = Math.round(target * coupon.amount / 100);
      if (coupon.max > 0) value = Math.min(value, coupon.max);
    }
    return Math.max(0, Math.min(value, target));
  };
  const subtotal = sum(lines);
  const plain = { offer: null, slugs: [], full: 0, saving: 0, couponSaving: couponOn(lines) };
  const combos = offers.filter(o => o.type === 'combo' && o.pick_count > 1).map(offer => {
    const set = comboPool(offer, lines).slice(0, offer.pick_count);
    if (set.length < offer.pick_count) return null;
    const slugs = set.map(l => l.slug), full = set.reduce((n, l) => n + l.unit, 0), saving = full - offer.combo_price;
    if (saving <= 0) return null;
    // Bottles left over. A coupon may only work on these. Offers that need different fragrances leave out the whole line.
    const outside = lines.map(l => ({ ...l, qty: offer.allow_duplicates ? l.qty - slugs.filter(s => s === l.slug).length : slugs.includes(l.slug) ? 0 : l.qty })).filter(l => l.qty > 0);
    return { offer, slugs, full, saving, couponSaving: coupon && coupon.comboMode === 'never' ? 0 : couponOn(outside) };
  }).filter(Boolean).sort((a, b) => b.saving - a.saving || a.offer.id - b.offer.id);
  const worth = x => x.saving + x.couponSaving;
  const best = [plain, ...combos].reduce((a, b) => worth(b) > worth(a) ? b : a);
  return { ...best, subtotal, discount: worth(best), total: subtotal - worth(best), bestCombo: combos[0] || null, plainCoupon: plain.couponSaving };
}
