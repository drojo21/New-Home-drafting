// New Home Drafting — fee estimator (pricing logic only, no DOM).
// ─────────────────────────────────────────────────────────────────
// EDIT YOUR PRICES HERE. These are starting placeholders, not your real rates.
//   rate      = dollars per square foot of drafted area
//   minimum   = smallest fee you'll take for that project type
//   weeks     = typical turnaround [fastest, slowest]
const ESTIMATOR_CONFIG = {
  projectTypes: {
    custom:   { label: 'Custom Home',  rate: 1.50, minimum: 2500, weeks: [4, 6] },
    casita:   { label: 'Casita / ADU', rate: 1.75, minimum: 1500, weeks: [2, 3] },
    addition: { label: 'Addition',     rate: 2.25, minimum: 1200, weeks: [2, 4] },
    remodel:  { label: 'Remodel',      rate: 2.00, minimum: 1000, weeks: [2, 4] },
  },
  twoStoryMultiplier: 1.10,   // +10% for a second story
  rushMultiplier: 1.25,       // +25% for rush delivery
  rushWeeksFactor: 0.6,       // rush turnaround ≈ 60% of normal
  extras: {
    renderings: { label: '3D renderings', price: 750 },
    asBuilt:    { label: 'As-built drawings of existing home', price: 500, onlyFor: ['addition', 'remodel'] },
  },
  rangeLow: 0.9,              // shown range = estimate × 0.9 … × 1.15
  rangeHigh: 1.15,
  roundTo: 50,
  sqft: { min: 100, max: 10000 },
};

function roundTo(n, step) { return Math.round(n / step) * step; }

function estimateFee(input, config = ESTIMATOR_CONFIG) {
  const type = config.projectTypes[input && input.projectType];
  if (!type) return { ok: false, error: 'Choose a project type.' };

  const sqft = Number(String(input.sqft ?? '').replace(/[,\s]/g, ''));
  if (!Number.isFinite(sqft) || sqft < config.sqft.min || sqft > config.sqft.max) {
    return { ok: false, error: `Enter a square footage between ${config.sqft.min.toLocaleString('en-US')} and ${config.sqft.max.toLocaleString('en-US')}.` };
  }

  const lines = [];
  let base = Math.max(sqft * type.rate, type.minimum);
  lines.push({ label: `${type.label} drafting`, amount: base });

  if (input.stories === 2) {
    const add = base * (config.twoStoryMultiplier - 1);
    lines.push({ label: 'Second story', amount: add });
    base += add;
  }

  const extras = [];
  for (const key of input.extras || []) {
    const extra = config.extras[key];
    if (!extra) continue;
    if (extra.onlyFor && !extra.onlyFor.includes(input.projectType)) continue;
    lines.push({ label: extra.label, amount: extra.price });
    extras.push(key);
    base += extra.price;
  }

  let [wMin, wMax] = type.weeks;
  if (input.rush) {
    const add = base * (config.rushMultiplier - 1);
    lines.push({ label: 'Rush delivery', amount: add });
    base += add;
    wMin = Math.max(1, Math.round(wMin * config.rushWeeksFactor));
    wMax = Math.max(wMin, Math.round(wMax * config.rushWeeksFactor));
  }

  return {
    ok: true,
    projectType: input.projectType,
    projectLabel: type.label,
    sqft,
    stories: input.stories === 2 ? 2 : 1,
    extras,
    rush: !!input.rush,
    low: roundTo(base * config.rangeLow, config.roundTo),
    high: roundTo(base * config.rangeHigh, config.roundTo),
    weeks: [wMin, wMax],
    lines: lines.map(l => ({ label: l.label, amount: roundTo(l.amount, 10) })),
  };
}

function formatMoney(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

function summarizeEstimate(est) {
  if (!est || !est.ok) return '';
  const parts = [`${est.projectLabel}, ${est.sqft.toLocaleString('en-US')} sq ft`, est.stories === 2 ? '2 stories' : '1 story'];
  est.lines.slice(1).forEach(l => { if (l.label !== 'Second story') parts.push(l.label); });
  const weeks = est.weeks[0] === est.weeks[1] ? `${est.weeks[0]}` : `${est.weeks[0]}–${est.weeks[1]}`;
  return `Online estimate: ${formatMoney(est.low)}–${formatMoney(est.high)} (${parts.join(', ')}; about ${weeks} weeks)`;
}

const NHDEstimator = { ESTIMATOR_CONFIG, estimateFee, formatMoney, summarizeEstimate };
if (typeof module !== 'undefined' && module.exports) module.exports = NHDEstimator;
if (typeof window !== 'undefined') window.NHDEstimator = NHDEstimator;
