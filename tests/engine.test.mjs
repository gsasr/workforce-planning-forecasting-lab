import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { forecast, project, runModel } from '../site/engine.mjs';

const pack = JSON.parse(await readFile(new URL('../site/lab.json', import.meta.url)));
const fixtures = JSON.parse(await readFile(new URL('../evidence/python-predictions.json', import.meta.url)));
test('Exported models match Python', () => {
  for (const [kind, model] of Object.entries(pack.models)) {
    for (const [name, history] of Object.entries(pack.history)) {
      for (let h = 1; h <= 12; h++) {
        const expected = fixtures[kind][name][h - 1];
        assert.ok(Math.abs(runModel(model, history, h).point - expected) <= 1e-8);
      }
    }
  }
});

test('Scenario equations, signs and extremes', () => {
  const policy = { productivity: 2, fte: 10, absence: .1, availability: .8, paid: 100,
    cost_fte: 1000, burden: 1.4, installed: 1200 };
  const base = project(1440, policy);
  assert.equal(base.hours, 720);
  assert.equal(base.fte, 10);
  assert.equal(base.available, 600);
  assert.equal(base.gap, -120);
  assert.equal(base.cost, 14000);
  assert.ok(Math.abs(project(1440, policy, { raise: 10 }).cost - 15400) <= 1e-8);
  assert.ok(project(1440, policy, { productivity: 10 }).fte < base.fte);
  assert.ok(project(1440, policy, { absence: 10 }).fte > base.fte);
  assert.ok(project(1440, policy, { availability: -15 }).available <= base.available);
  assert.ok(Object.values(project(1e8, policy, { absence: 1e9, demand: -1000, productivity: -1000, cost: Infinity })).every(Number.isFinite));
});

test('Aligned residuals transform through all layers', () => {
  const name = 'Campinas';
  const [base] = forecast(pack, name, pack.winner, 1);
  const [scenario] = forecast(pack, name, pack.winner, 1, { demand: 20, raise: 10 });
  for (const level of ['i80', 'i95']) {
    for (const position of [0, 1]) {
      assert.ok(Math.abs(scenario.interval.fte[level][position] - base.interval.fte[level][position] * 1.2) <= 1e-8);
      assert.ok(Math.abs(scenario.interval.cost[level][position] - base.interval.cost[level][position] * 1.32) <= 1e-6);
    }
  }
  const [total] = forecast(pack, 'Todas', pack.winner, 1);
  const parts = Object.keys(pack.history).map(unit => forecast(pack, unit, pack.winner, 1)[0]);
  assert.ok(Math.abs(parts.reduce((a, p) => a + p.fte, 0) - total.fte) < 1e-8);
  assert.notEqual(parts.reduce((a, p) => a + p.interval.orders.i95[1], 0), total.interval.orders.i95[1]);
  assert.ok(total.interval.gap.i95[0] <= total.interval.gap.i80[0]);
  assert.equal(forecast(pack, name, 'ridge', 1)[0].interval.fte.i95, null);
});

test('six-month calibration retains asymmetric quantiles and reports the correct sample', () => {
  const last = forecast(pack, 'Todas', pack.winner, 6).at(-1);
  const slice = pack.coverage.find(x => x.unit === 'Todas' && x.h === 6);
  assert.equal(Math.round(last.orders), 30185);
  assert.deepEqual(last.interval.orders.i80.map(Math.round), [30424, 39363]);
  assert.ok(last.orders < last.interval.orders.i80[0]);
  assert.equal(slice.n, 6);
  assert.equal(slice.i80.coverage, 4/6);
});
