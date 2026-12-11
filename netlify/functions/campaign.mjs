// GET /api/campaign  →  { "raised": 15868, "as_of": 1796967055, "updated": 1796967055 }
//
// Live total for the Equipment Drive meter. The scheduled bookkeeping run writes the
// QuickBooks total of 2026 gifts and grants (card, check and cash) onto the Stripe
// donation product as metadata:
//   campaign_raised        = whole dollars, e.g. "15868"
//   campaign_raised_as_of  = Unix seconds when that total was taken
// This adds every paid online donation made since then, so a donor sees their gift
// on the meter within a minute instead of waiting for the next bookkeeping run.
// Nothing is written back. If the metadata is missing, the site keeps the number
// it was built with (_data/campaign.yml).

import { CartError, getStripe, json } from '../lib/shop.mjs';

export const DONATION_PRODUCT = process.env.STRIPE_DONATION_PRODUCT || 'prod_TZmuq7LsgNaAhH';

export function readCampaignBaseline(product) {
  const meta = (product && product.metadata) || {};
  const raised = Number.parseInt(meta.campaign_raised, 10);
  if (!Number.isFinite(raised) || raised < 0) return null;
  const raw = String(meta.campaign_raised_as_of || '').trim();
  const since = /^\d+$/.test(raw) ? Number(raw) : Math.floor(Date.parse(raw) / 1000);
  if (!Number.isFinite(since)) return null;
  return { raised, since };
}

// Cents given to the donation product in paid Checkout Sessions (Buy Button,
// Payment Link or cart) created at or after `since`, and the newest such gift.
export async function donationsSince(stripe, productId, since) {
  let cents = 0;
  let latest = null;
  const list = stripe.checkout.sessions.list({ status: 'complete', created: { gte: since }, limit: 100, expand: ['data.line_items'] });
  for await (const session of list) {
    if (session.payment_status !== 'paid') continue;
    for (const li of (session.line_items && session.line_items.data) || []) {
      const product = li.price && (typeof li.price.product === 'string' ? li.price.product : li.price.product && li.price.product.id);
      if (product !== productId) continue;
      cents += li.amount_total || 0;
      latest = Math.max(latest || 0, session.created);
    }
  }
  return { cents, latest };
}

export function createHandler(stripeFactory = getStripe) {
  return async function handler(req) {
    const origin = req.headers.get('origin');
    if (req.method === 'OPTIONS') return json(204, {}, origin, 'GET, OPTIONS');
    try {
      const stripe = stripeFactory();
      const base = readCampaignBaseline(await stripe.products.retrieve(DONATION_PRODUCT));
      if (!base) return json(503, { error: 'The campaign total is not set yet.' }, origin, 'GET, OPTIONS');
      const { cents, latest } = await donationsSince(stripe, DONATION_PRODUCT, base.since);
      const res = json(200, {
        raised: base.raised + Math.round(cents / 100),
        as_of: base.since,
        updated: Math.max(base.since, latest || 0),
      }, origin, 'GET, OPTIONS');
      res.headers.set('Cache-Control', 'public, max-age=60');
      return res;
    } catch (err) {
      if (err instanceof CartError) return json(err.status, { error: err.message }, origin, 'GET, OPTIONS');
      return json(502, { error: 'The campaign total is unavailable right now.' }, origin, 'GET, OPTIONS');
    }
  };
}

export default createHandler();
export const config = { path: '/api/campaign' };
