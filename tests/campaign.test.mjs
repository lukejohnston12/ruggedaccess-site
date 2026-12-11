// Run with: npm test   (Stripe is faked, no network)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createHandler, readCampaignBaseline, DONATION_PRODUCT } from '../netlify/functions/campaign.mjs';

const AS_OF = 1796967055;
const line = (product, cents, quantity = 1) => ({ quantity, amount_total: cents, price: { id: 'price_x', product } });

function fakeStripe({ metadata = { campaign_raised: '15868', campaign_raised_as_of: String(AS_OF) }, sessions = [], fail = false } = {}) {
  const calls = { listed: [] };
  return {
    calls,
    products: {
      async retrieve(id) {
        if (fail) throw new Error('Stripe is down');
        assert.equal(id, DONATION_PRODUCT);
        return { id, metadata };
      },
    },
    checkout: {
      sessions: {
        list(params) {
          calls.listed.push(params);
          const rows = sessions.filter((s) => s.created >= params.created.gte);
          return { async *[Symbol.asyncIterator]() { yield* rows; } };
        },
      },
    },
  };
}

const get = (origin = 'https://ruggedaccess.org') => new Request('https://ruggedaccess.netlify.app/api/campaign', { headers: { Origin: origin } });

test('readCampaignBaseline accepts a Unix time or a date and rejects junk', () => {
  assert.deepEqual(readCampaignBaseline({ metadata: { campaign_raised: '100', campaign_raised_as_of: '1700000000' } }), { raised: 100, since: 1700000000 });
  assert.equal(readCampaignBaseline({ metadata: { campaign_raised: '100', campaign_raised_as_of: '2026-12-11' } }).since, Math.floor(Date.parse('2026-12-11') / 1000));
  assert.equal(readCampaignBaseline({ metadata: {} }), null);
  assert.equal(readCampaignBaseline({ metadata: { campaign_raised: 'lots', campaign_raised_as_of: '1700000000' } }), null);
  assert.equal(readCampaignBaseline({ metadata: { campaign_raised: '100' } }), null);
});

test('adds paid online gifts made after the bookkeeping total, and only those', async () => {
  const stripe = fakeStripe({
    sessions: [
      { created: AS_OF + 60, payment_status: 'paid', line_items: { data: [line(DONATION_PRODUCT, 5000)] } }, // counts: $50
      { created: AS_OF + 120, payment_status: 'paid', line_items: { data: [line(DONATION_PRODUCT, 2550)] } }, // counts: $25.50
      { created: AS_OF - 60, payment_status: 'paid', line_items: { data: [line(DONATION_PRODUCT, 99900)] } }, // already in the total
      { created: AS_OF + 180, payment_status: 'unpaid', line_items: { data: [line(DONATION_PRODUCT, 10000)] } }, // not paid
      { created: AS_OF + 240, payment_status: 'paid', line_items: { data: [line('prod_hat', 4000, 1)] } }, // a hat, not a gift
    ],
  });
  const res = await createHandler(() => stripe)(get());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=60');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://ruggedaccess.org');
  assert.deepEqual(await res.json(), { raised: 15868 + 76, as_of: AS_OF, updated: AS_OF + 120 });
  assert.equal(stripe.calls.listed[0].created.gte, AS_OF);
});

test('with no new gifts it returns the bookkeeping total as is', async () => {
  const res = await createHandler(() => fakeStripe())(get());
  assert.deepEqual(await res.json(), { raised: 15868, as_of: AS_OF, updated: AS_OF });
});

test('missing metadata or a Stripe error leaves the built number in place', async () => {
  const unset = await createHandler(() => fakeStripe({ metadata: {} }))(get());
  assert.equal(unset.status, 503);
  const down = await createHandler(() => fakeStripe({ fail: true }))(get());
  assert.equal(down.status, 502);
  assert.equal((await down.json()).error, 'The campaign total is unavailable right now.');
});

test('answers CORS preflight and withholds CORS from other sites', async () => {
  const pre = await createHandler(() => fakeStripe())(new Request('https://x/api/campaign', { method: 'OPTIONS', headers: { Origin: 'https://ruggedaccess.org' } }));
  assert.equal(pre.status, 204);
  const other = await createHandler(() => fakeStripe())(get('https://evil.example'));
  assert.equal(other.headers.get('Access-Control-Allow-Origin'), null);
});
