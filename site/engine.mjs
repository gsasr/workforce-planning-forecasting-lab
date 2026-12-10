export const defaults = Object.freeze({
  demand: 0, productivity: 0, availability: 0, absence: 0, raise: 0, cost: 0,
});
export const limits = Object.freeze({
  demand: [-50, 100], productivity: [-50, 100], availability: [-45, 15],
  absence: [-8, 45], raise: [-20, 50], cost: [-30, 100],
});
const sum = values => values.reduce((a, b) => a + b, 0);
const mean = values => sum(values) / values.length;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const sine = [0, .5, .866025403784, 1, .866025403784, .5, 0, -.5, -.866025403784, -1, -.866025403784, -.5];

export function runModel(model, history, h) {
  const series = [];
  for (const value of history) series.push(value ?? series.at(-1));
  const recent = series.slice(-6);
  const scale = mean(series.slice(-12));
  const month = (history.length + h - 1) % 12;
  const x = [series.at(-1) / scale, mean(recent.slice(-3)) / scale, 1,
    series.at(h - 13) / scale, (mean(recent.slice(-3)) - mean(recent.slice(0, 3))) / scale,
    sine[month], sine[(month + 3) % 12], history.length / 84];
  let ratio;
  switch (model.kind) {
    case 'naive': ratio = x[0]; break;
    case 'seasonal': ratio = x[3]; break;
    case 'moving': ratio = x[1]; break;
    case 'trend': ratio = (mean(recent) + (2.5 + h) * sum(recent.map((v, i) => (i - 2.5) * v)) / 17.5) / scale; break;
    case 'ridge': {
      const [intercept, ...weights] = model.params[h - 1];
      ratio = intercept + sum(weights.map((weight, i) => weight * x[i]));
      break;
    }
    case 'boost': {
      const [intercept, stumps] = model.params[h - 1];
      ratio = intercept + sum(stumps.map(([j, split, left, right]) => x[j] <= split ? left : right));
      break;
    }
    default: throw new Error('Unsupported model');
  }
  return { point: Math.max(0, scale * ratio), scale };
}

export function project(demand, policy, inputs = defaults) {
  const s = Object.fromEntries(Object.entries(limits).map(([k, [lo, hi]]) => [
    k, clamp(Number.isFinite(inputs[k]) ? inputs[k] : 0, lo, hi) / 100,
  ]));
  const productivity = policy.productivity * (1 + s.productivity);
  const absence = clamp(policy.absence + s.absence, 0, .85);
  const availability = clamp(policy.availability + s.availability, .1, 1);
  const hoursPerFte = policy.paid * availability * (1 - absence);
  const orders = Math.max(0, demand * (1 + s.demand));
  const hours = orders / productivity;
  const fte = hours / hoursPerFte;
  const available = Math.min(policy.fte * hoursPerFte, policy.installed / productivity);
  const costFte = policy.cost_fte * policy.burden * (1 + s.raise) * (1 + s.cost);
  return { orders, hours, fte, available, installed: policy.installed, staffed: policy.fte, gap: available - hours,
    cost: fte * costFte, staffedCost: policy.fte * costFte, productivity, absence, availability };
}

function quantile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  return sorted[low] + (sorted[Math.ceil(index)] - sorted[low]) * (index - low);
}

export function forecast(pack, unit, kind, months, scenario = defaults) {
  const all = Object.keys(pack.history);
  const names = unit === 'Todas' ? all : [unit];
  const keys = ['orders', 'hours', 'fte', 'available', 'installed', 'staffed', 'gap', 'cost', 'staffedCost'];
  const aggregate = (terms, draw) => {
    const projections = terms.map(({name, point, scale}) => {
      const error = draw ? draw[all.indexOf(name)] * scale : 0;
      return project(Math.max(0, point + error), pack.policy[name], scenario);
    });
    return Object.fromEntries(keys.map(k => [k, sum(projections.map(p => p[k]))]));
  };
  return Array.from({length: months}, (_, index) => {
    const h = index + 1;
    const terms = names.map(name => ({ name, ...runModel(pack.models[kind], pack.history[name], h) }));
    const point = aggregate(terms);
    const samples = kind === pack.winner ? pack.draws[h].map(draw => aggregate(terms, draw)) : [];
    const band = (key, low, high) => samples.length
      ? [quantile(samples.map(s => s[key]), low), quantile(samples.map(s => s[key]), high)] : null;
    return { ...point, h, interval: Object.fromEntries(keys.map(k => [k, {
      i80: band(k, .10, .90), i95: band(k, .025, .975),
    }])) };
  });
}
