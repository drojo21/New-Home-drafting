const test = require('node:test');
const assert = require('node:assert/strict');
const { estimateFee, summarizeEstimate, ESTIMATOR_CONFIG } = require('../js/estimator.js');

const roundTo50 = (n) => Math.round(n / 50) * 50;

test('custom home uses per-square-foot rate and rounds the range', () => {
  const e = estimateFee({ projectType: 'custom', sqft: 2400, stories: 1 });
  assert.equal(e.ok, true);
  // 2400 × 1.50 = 3600 → 3240 … 4140, rounded to $50
  assert.equal(e.low, 3250);
  assert.equal(e.high, 4150);
  assert.deepEqual(e.weeks, [4, 6]);
});

test('minimum fee applies to small projects', () => {
  const e = estimateFee({ projectType: 'remodel', sqft: 200, stories: 1 });
  assert.equal(e.lines[0].amount, ESTIMATOR_CONFIG.projectTypes.remodel.minimum);
});

test('accepts comma-formatted square footage', () => {
  assert.equal(estimateFee({ projectType: 'custom', sqft: '2,400' }).sqft, 2400);
});

test('second story, add-ons and rush stack in order', () => {
  const e = estimateFee({ projectType: 'addition', sqft: 1000, stories: 2, extras: ['renderings', 'asBuilt'], rush: true });
  // 2250 → ×1.10 = 2475 → +750 +500 = 3725 → ×1.25 = 4656.25
  assert.equal(e.low, roundTo50(4656.25 * 0.9));
  assert.equal(e.high, roundTo50(4656.25 * 1.15));
  assert.deepEqual(e.lines.map(l => l.label), ['Addition drafting', 'Second story', '3D renderings', 'As-built drawings of existing home', 'Rush delivery']);
  assert.deepEqual(e.weeks, [1, 2]);
});

test('as-built add-on is ignored for new construction', () => {
  const e = estimateFee({ projectType: 'custom', sqft: 2000, extras: ['asBuilt'] });
  assert.deepEqual(e.extras, []);
});

test('unknown extras are ignored', () => {
  assert.deepEqual(estimateFee({ projectType: 'casita', sqft: 600, extras: ['pool'] }).extras, []);
});

test('rejects bad input', () => {
  assert.equal(estimateFee({ projectType: 'castle', sqft: 2000 }).ok, false);
  assert.equal(estimateFee({ projectType: 'custom', sqft: '' }).ok, false);
  assert.equal(estimateFee({ projectType: 'custom', sqft: 50 }).ok, false);
  assert.equal(estimateFee({ projectType: 'custom', sqft: 20000 }).ok, false);
  assert.equal(estimateFee({ projectType: 'custom', sqft: 'abc' }).ok, false);
});

test('summary is readable for the quote form', () => {
  const s = summarizeEstimate(estimateFee({ projectType: 'casita', sqft: 640, stories: 1, extras: ['renderings'] }));
  assert.match(s, /^Online estimate: \$[\d,]+–\$[\d,]+ \(Casita \/ ADU, 640 sq ft, 1 story, 3D renderings; about 2–3 weeks\)$/);
  assert.equal(summarizeEstimate({ ok: false }), '');
});
