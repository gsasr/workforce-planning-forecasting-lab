import { defaults, limits, forecast, runModel } from './engine.mjs';

const names = { naive: 'Naive', seasonal: 'Naive sazonal', moving: 'Média móvel (3)', trend: 'Tendência (6)', ridge: 'Ridge por horizonte', boost: 'Gradient boosting' };
const fields = { demand: 'Demanda (%)', productivity: 'Produtividade (%)', availability: 'Disponibilidade (p.p.)',
  absence: 'Absenteísmo (p.p.)', raise: 'Reajuste salarial (%)', cost: 'Custo base por FTE (%)' };
const cases = [
  ['Sazonalidade de demanda', 'Em que meses vale preparar capacidade extra?', 'Compare os picos mensais com o ano anterior na curva histórica.', 'A sazonalidade pode mudar com o mix de contratos.', 'Valide o calendário comercial com Operações.', 'Todas', 12, {}],
  ['Déficit futuro', 'As equipes absorvem um volume adicional de pedidos?', 'Avalie saldo negativo sob aumento de 25% e indisponibilidade adicional.', 'O caso pressupõe que a operação mantém a produtividade média.', 'Compare horas extras, priorização de carteira e terceirização.', 'Campinas', 6, { demand: 25, absence: 7 }],
  ['Excesso de capacidade', 'Qual folga surge com demanda 30% menor?', 'Compare horas disponíveis e requeridas no cenário.', 'A queda é uma hipótese de estresse sem probabilidade associada.', 'Avalie o aproveitamento da folga por meio de realocação agregada.', 'Recife', 6, { demand: -30 }],
  ['Ganho de produtividade', 'Quanto dimensionamento muda com ganho de 18%?', 'Compare FTE e custo com o cenário base.', 'O ganho é constante e a restrição física permanece fixa.', 'Teste a produtividade em uma operação piloto.', 'Curitiba', 6, { productivity: 18 }],
  ['Reajuste e custo de pessoal', 'Quanto reservar para um reajuste de 10%?', 'O custo por FTE muda sem alterar o volume requerido.', 'Encargos são um multiplicador sintético fixo.', 'Valide a premissa orçamentária com Finanças.', 'Todas', 6, { raise: 10 }],
  ['Comparação entre unidades', 'A folga em uma unidade coincide com déficit em outra?', 'Alterne a unidade para comparar produtividade, FTE e horas de saldo.', 'A transferência de capacidade entre unidades depende de restrições locais.', 'Mapeie as atividades que podem ser redistribuídas.', 'Goiânia', 6, {}],
  ['Choque e deterioração', 'Qual é a consequência de uma ruptura para a confiança no modelo?', 'Compare o choque econômico com o teste observado na tabela de monitoramento.', 'O choque é sintético e o modelo permanece fixo durante o teste.', 'Reavalie o modelo após observar os novos volumes e antes de usá-lo para fechar orçamento.', 'Todas', 3, { demand: 38 }],
  ['Planejar sob incerteza', 'Qual compromisso é prudente com intervalo amplo?', 'Compare os intervalos de 80% e 95% e examine a cobertura medida.', 'A faixa descreve erro de demanda em condições históricas. Riscos operacionais podem ampliá-la.', 'Planeje gatilhos e alternativas reversíveis para vários níveis de demanda.', 'Todas', 12, {}],
];
const $ = id => document.getElementById(id);
const br = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 0});
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const money = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL', maximumFractionDigits: 0});
const fmt = value => value == null ? '—' : br.format(value);
const dec = value => value == null ? '—' : decimal.format(value);
const pct = value => value == null ? '—' : dec(value * 100) + '%';
const month = (artifact, h) => {
  const [year, m] = artifact.months.at(-1).split('-').map(Number);
  return new Date(Date.UTC(year, m - 1 + h)).toISOString().slice(0, 7);
};

function make(tag, content = '') {
  const node = document.createElement(tag);
  node.textContent = content;
  return node;
}

function options(select, entries) {
  select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
}

function table(container, title, headers, rows) {
  const node = make('table');
  node.createCaption().textContent = title;
  const header = node.createTHead().insertRow();
  for (const name of headers) {
    const cell = make('th', name);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = node.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    tr.append(...row.map(value => make('td', value)));
  }
  container.replaceChildren(node);
  container.tabIndex = 0;
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', title);
}

function plot(artifact, unit, result, coverage) {
  const data = unit === 'Todas' ? Object.values(artifact.history) : [artifact.history[unit]];
  const last = data[0].length - 24;
  const past = data[0].slice(last).map((_, i) => {
    const terms = data.map(s => s[last + i]);
    return terms.some(x => x == null) ? null : terms.reduce((a, b) => a + b, 0);
  });
  const future = result.map(r => r.orders);
  const band = result.map(r => r.interval.orders[coverage]);
  const all = [...past.filter(x => x != null), ...future, ...band.filter(Boolean).flat()];
  const min = Math.max(0, Math.min(...all) * .9);
  const max = Math.max(min + 1, Math.max(...all) * 1.07);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  function shape(tag, attrs, content) {
    const e = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) e.setAttribute(key, value);
    if (content) e.textContent = content;
    svg.append(e);
  }
  const width = Math.max(270, Math.round($('plot').getBoundingClientRect().width));
  const height = width < 550 ? 236 : 306;
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.setAttribute('class', 'chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Pedidos observados e previstos por mês. Consulte os dados abaixo para valores exatos.');
  const x = i => 57 + i * (width - 73) / (past.length + future.length - 1);
  const y = v => height - 36 - (v - min) * (height - 53) / (max - min);
  for (let i = 0; i < 5; i++) {
    const v = min + i * (max - min) / 4;
    shape('line', { x1: 57, x2: width - 16, y1: y(v), y2: y(v), stroke: '#dbe2ef' });
    shape('text', { x: 1, y: y(v) + 4, fill: '#526078', 'font-size': 11 }, fmt(v));
  }
  const cut = (x(23) + x(24)) / 2;
  shape('line', {x1: cut, x2: cut, y1: 10, y2: height - 35, stroke: '#65738d', 'stroke-dasharray': '4 4'});
  if (band[0]) {
    const upper = band.map((b, i) => x(i + 24) + ',' + y(b[1]));
    const lower = band.map((b, i) => x(i + 24) + ',' + y(b[0])).reverse();
    shape('polygon', { points: [...upper, ...lower].join(' '), fill: '#ded9ff' });
    if (band.length === 1) shape('line', {x1: x(24), x2: x(24), y1: y(band[0][0]), y2: y(band[0][1]), stroke: '#c1b4fa', 'stroke-width': 10});
  }
  function line(values, offset, color) {
    const segments = [];
    let segment = [];
    values.forEach((v, i) => {
      if (v == null) { segments.push(segment); segment = []; }
      else segment.push([x(i + offset), y(v)]);
    });
    segments.push(segment);
    for (const coordinates of segments.filter(a => a.length)) {
      shape('polyline', { points: coordinates.map(c => c.join(',')).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.6 });
      if (coordinates.length === 1) shape('circle', {cx: coordinates[0][0], cy: coordinates[0][1], r: 4, fill: color});
    }
  }
  line(past, 0, '#254eaf');
  line(future, 24, '#6250b1');
  const ticks = width < 490 ? [0, 12, 23, 23 + future.length] : [0, 6, 12, 18, 23, 23 + future.length];
  for (const index of ticks) {
    if (future.length < 4 && index === 23) continue;
    shape('text', {x: x(index), y: height - 10, 'text-anchor': index === ticks.at(-1) ? 'end' : 'middle',
      fill: '#526078', 'font-size': 11}, month(artifact, index - 23));
  }
  const legend = make('ul');
  legend.className = 'legend';
  const keys = ['Azul · realizado', 'Violeta · previsão'];
  if (band[0]) keys.push('Faixa lilás · intervalo ' + (coverage === 'i80' ? '80%' : '95%'));
  legend.append(...keys.map(k => make('li', k)));
  $('plot').replaceChildren(svg, legend);
  return past;
}

function showEvaluation(pack, selectedUnit) {
  const h = Number($('evaluation').value);
  const point = pack.test.filter(row => row.h === h && row.unit === selectedUnit);
  table($('metrics'), 'Teste final · ' + selectedUnit, ['Modelo', 'N', 'MAE', 'RMSE', 'WAPE', 'MASE', 'Viés'],
    point.map(r => [names[r.model], r.n, dec(r.mae), dec(r.rmse), pct(r.wape), dec(r.mase), dec(r.bias)]));
  const interval = pack.coverage.filter(r => r.h === h && (h ? r.unit === selectedUnit : [selectedUnit, ...(selectedUnit === 'Todas' ? Object.keys(pack.history) : []), 'Choque', 'Outros meses'].includes(r.unit)));
  table($('intervals'), 'Cobertura e largura em pedidos', ['População', 'N', 'Cob. 80%', 'Largura 80%', 'Score 80%', 'Cob. 95%', 'Largura 95%', 'Score 95%'],
    interval.map(r => [r.unit, r.n, pct(r.i80?.coverage), dec(r.i80?.width), dec(r.i80?.score),
      pct(r.i95?.coverage), dec(r.i95?.width), dec(r.i95?.score)]));
  const labels = ['Teste observado', 'Mudança na demanda', 'Perda de produtividade', 'Choque econômico'];
  table($('drift'), 'Um mês à frente · todas as unidades', ['Experimento', 'WAPE', 'Viés em pedidos', 'Cob. 80%', 'Viés em horas', 'Janelas em alerta', 'Sinal produtividade'],
    Object.values(pack.monitor).map((r, i) => [labels[i], pct(r.point.wape), dec(r.point.bias), pct(r.interval.i80.coverage), dec(r.hours_bias),
      r.windows.filter(w => w.alert).length + ' / ' + r.windows.length, r.productivity_alert ? 'Sim' : '—']));
}

// Decision experiment. Keep the published seasonal winner and calibration split frozen.
export function decision(pack, unit, h, shortage, idle, level, origin = 83, demand = 0) {
  if (pack.winner !== 'seasonal' || ![1,3,6,12].includes(h) || ![.8,.95].includes(level)
      || ![shortage,idle].every(x => Number.isFinite(x) && x > 0 && x <= 10000)
      || !Number.isInteger(origin) || origin < 71 || origin > 83) throw new RangeError('Invalid decision');
  const units = Object.keys(pack.history);
  const names = unit === 'Todas' ? units : [unit];
  const terms = names.map(name => ({
    i: units.indexOf(name), ...runModel(pack.models.seasonal, pack.history[name].slice(0,origin+1),h)
  }));
  const factor = 1 + Math.max(-50,Math.min(100,Number.isFinite(demand) ? demand : 0))/100;
  const total = draw => terms.reduce((v,t) => v + Math.max(0,t.point + (draw ? draw[t.i]*t.scale : 0))*factor,0);
  const point = total(null);
  const values = pack.draws[h].map(total).sort((a,b) => a-b);
  const n = values.length;
  const q = shortage/(shortage+idle);
  const plan = values[Math.max(0, Math.ceil(n*q)-1)];
  const rank = Math.ceil((n+1)*level);
  const widths = values.map(v => Math.abs(v-point)).sort((a,b) => a-b);
  const radius = widths[rank-1];
  const band = rank > n ? null : [Math.max(0,point-radius),point+radius];
  const losses = capacity => values.reduce((v,x) => v + loss(x,capacity,shortage,idle),0)/n;
  return {n,q,point,plan,band,rank,baseLoss:losses(point),planLoss:losses(plan)};
}

export function loss(actual, capacity, shortage, idle) {
  return actual > capacity ? (actual-capacity)*shortage : (capacity-actual)*idle;
}

export function replay(pack, unit, h, shortage, idle, level) {
  const series = unit === 'Todas' ? Object.values(pack.history) : [pack.history[unit]];
  let n=0, hits=0, base=0, plan=0, width=0;
  for (let origin=71; origin+h<=83; origin++) {
    const actuals = series.map(values => values[origin+h]);
    if (!actuals.every(Number.isFinite)) continue;
    const actual = actuals.reduce((a,b) => a+b,0);
    const d = decision(pack,unit,h,shortage,idle,level,origin);
    n++;
    base += loss(actual,d.point,shortage,idle);
    plan += loss(actual,d.plan,shortage,idle);
    if (!d.band) continue;
    hits += Number(d.band[0]<=actual && actual<=d.band[1]);
    width += d.band[1]-d.band[0];
  }
  return {n,hits,base: n ? base/n : null,plan: n ? plan/n : null,width: n ? width/n : null};
}

function addDecision(render) {
  const box = make('section');
  box.className = 'panel';
  box.id = 'decisao';
  box.innerHTML = `<span class="eyebrow">Economia da capacidade · Aranduva</span>
  <h2>Quanto custa errar o volume?</h2>
  <p>Compare o custo de deixar um pedido sem atendimento com o de reservar capacidade para um pedido que não chega. Altere as premissas em reais por pedido.</p>
  <div class="filters"><label>Falta (R$)<input id="shortage" type="number" value="40" min="0.01" max="10000" step="0.01"></label>
  <label>Ociosidade (R$)<input id="idle" type="number" value="10" min="0.01" max="10000" step="0.01"></label></div>
  <p id="choice" class="notice" role="status"></p>
  <div class="table-wrap" id="penalties"></div>
  <p id="held" class="caption"></p>
  <details open><summary>O intervalo resiste ao teste histórico?</summary><p id="rank"></p></details>
  <details><summary>Premissas e limites da decisão</summary>
  <p>Comparamos a previsão sazonal com o quantil empírico dado por falta ÷ (falta + ociosidade). Cada cenário pesa igualmente. Perda = pedidos em falta × custo de falta + capacidade ociosa × custo de ociosidade. Custos ilustrativos. A tabela varia apenas a demanda. Não inclui folha, limites físicos ou movimentação de equipes. Na visão consolidada, pressupõe capacidade compartilhada. Confira cada unidade.</p>
  <p>Usamos vetores históricos de erros por horizonte até dezembro de 2024. A faixa alternativa usa o erro absoluto ordenado na posição arredondada para cima de (n + 1) × nível nominal. A dependência temporal e as mudanças de regime impedem prometer cobertura. Mantemos a faixa empírica original para comparação.</p>
  <a href="https://github.com/gsasr/workforce-planning-forecasting-lab/blob/main/docs/meridian.md">Decisões de arquitetura e proposta do Meridian Studio</a></details>`;
  $('executivo').after(box);
  for (const id of ['shortage','idle']) $(id).addEventListener('input',render);
}

function showDecision(pack,unit,h,coverage,demand,observed) {
  const fields = [$('shortage'),$('idle')];
  if (fields.some(f => !f.value || !f.validity.valid)) {
    $('choice').textContent = 'Use valores de R$ 0,01 a R$ 10.000, com até duas casas decimais.';
    for (const id of ['penalties','held','rank']) $(id).replaceChildren();
    return;
  }
  const [s,i] = fields.map(f => f.valueAsNumber);
  const level = coverage === 'i80' ? .8 : .95;
  const d = decision(pack,unit,h,s,i,level,83,demand);
  const t = replay(pack,unit,h,s,i,level);
  $('choice').textContent = unit + ' · ' + month(pack,h) + ' · Quantil de custo ' + pct(d.q)
    + '. Capacidade de referência de ' + fmt(d.plan) + ' pedidos, contra ' + fmt(d.point)
    + ' na previsão sazonal. Amostra de ' + d.n + ' erros por horizonte.';
  table($('penalties'),'Perda média por mês simulado',
    ['Critério','Pedidos','Cenários de calibração','Teste de 2025'],
    [['Previsão pontual',fmt(d.point),money.format(d.baseLoss),t.n ? money.format(t.base) : '—'],
     ['Custo assimétrico',fmt(d.plan),money.format(d.planLoss),t.n ? money.format(t.plan) : '—']]);
  $('held').textContent = 'O teste reconstrói cada previsão com o histórico disponível na época, sem o ajuste de demanda. '
    + (t.n ? 'Em ' + t.n + ' observações, a perda média ' + (t.plan>t.base ? 'subiu ' : 'caiu ')
      + money.format(Math.abs(t.plan-t.base)) + '. ' : 'Sem observações completas. ')
    + 'Teste exploratório com dados fictícios. Sem garantia de economia.';
  $('rank').textContent = d.band ? 'Faixa simétrica de ' + pct(level) + ' para o cenário atual, de '
    + fmt(d.band[0]) + ' a ' + fmt(d.band[1]) + ' pedidos. '
    + (t.n ? 'Cobriu ' + t.hits + ' de ' + t.n + ' observações no teste. Largura média de ' + fmt(t.width)
      + ' pedidos.' : '') + (observed ? ' Faixa original no teste com cobertura de ' + pct(observed[coverage].coverage)
      + ' e largura média de ' + fmt(observed[coverage].width) + ' pedidos.' : '')
    : 'Sem faixa alternativa para ' + pct(level) + '. A posição exigida é ' + d.rank
      + ', mas há apenas ' + d.n + ' erros. A faixa original é descritiva.';
}

async function start() {
  const response = await fetch('lab.json');
  if (!response.ok) throw new Error('Model file unavailable');
  const pack = await response.json();
  if (pack.schema !== 1 || !pack.models[pack.winner]) throw new Error('Unsupported artifact');
  const units = Object.keys(pack.history);
  options($('unit'), [['Todas', 'Todas as unidades'], ...units.map(u => [u, u])]);
  options($('model'), Object.entries(names).map(([id, name]) => [id, name + (id === pack.winner ? ' · selecionado' : '')]));
  $('model').value = pack.winner;
  options($('case'), [['', 'Explorar livremente'], ...cases.map((v, i) => [i, v[0]])]);
  const inputs = Object.entries(fields).map(([key, title]) => {
    const label = make('label', title);
    const input = make('input');
    input.type = 'number';
    input.id = 'scenario-' + key;
    [input.min, input.max] = limits[key];
    input.step = '1';
    input.value = '0';
    label.append(input);
    $('scenario-controls').append(label);
    return [key, input];
  });
  addDecision(render);
  function render() {
    const unit = $('unit').value;
    const kind = $('model').value;
    const horizon = Number($('horizon').value);
    const coverage = $('coverage').value;
    const state = {...defaults, ...Object.fromEntries(inputs.map(([key, input]) => [key, input.valueAsNumber]))};
    const active = Object.keys(state).some(k => Number.isFinite(state[k]) && state[k] !== 0);
    const baseline = forecast(pack, unit, pack.winner, horizon);
    const scenario = forecast(pack, unit, pack.winner, horizon, state);
    const chosen = kind === pack.winner ? baseline : forecast(pack, unit, kind, horizon);
    const r = scenario.at(-1);
    const base = baseline.at(-1);
    const fteBand = r.interval.fte[coverage];
    const oBand = r.interval.orders[coverage];
    const costBand = r.interval.cost[coverage];
    $('overview-period').textContent = month(pack, horizon) + ' · mês final do horizonte · ' + (active ? 'simulação condicional' : 'previsão base');
    // Coverage is historical, not a probability conditional on the scenario.
    const observed = pack.coverage.find(row => row.unit === unit && row.h === horizon);
    showDecision(pack,unit,horizon,coverage,state.demand,observed);
    const outside = r.orders < oBand[0] || r.orders > oBand[1];
    const nominal = coverage === 'i80' ? '80%' : '95%';
    $('calibration').textContent = [
      outside ? 'O ponto está fora da faixa. Os erros históricos podem deslocar os dois limites para o mesmo lado da previsão.' : '',
      'A faixa de ' + nominal + ' vem dos quantis dos erros de calibração aplicados à demanda prevista.',
      observed ? 'Cobertura histórica neste horizonte e recorte: ' + pct(observed[coverage].coverage) + ' em ' + observed.n + (observed.n === 1 ? ' observação. Amostra insuficiente para avaliar a faixa.' : ' observações.') : '',
      'Teste um cenário adverso antes de assumir um compromisso de capacidade.'
    ].filter(Boolean).join(' ');
    const cardData = [
      ['Demanda', fmt(r.orders), fmt(oBand[0]) + ' a ' + fmt(oBand[1]) + ' pedidos'],
      ['FTE requerido', dec(r.fte), dec(fteBand[0]) + ' a ' + dec(fteBand[1]) + ' FTE'],
      ['Horas disponíveis', fmt(r.available), dec(r.staffed) + ' FTE programados'],
      ['Saldo de capacidade', fmt(r.gap) + ' h', r.gap < 0 ? 'Déficit' : 'Folga', r.gap < 0 ? 'risk' : 'positive'],
      ['Custo requerido', money.format(r.cost), money.format(costBand[0]) + ' a ' + money.format(costBand[1])],
    ];
    $('cards').replaceChildren(...cardData.map(([label, number, note, color]) => {
      const card = make('article');
      card.className = 'card';
      const value = make('strong', number);
      if (color) value.className = color;
      card.append(make('small', label), value, make('small', note));
      return card;
    }));
    const worst = scenario.reduce((a, b) => a.gap < b.gap ? a : b);
    const danger = scenario.filter(x => x.interval.gap[coverage][0] < 0).length;
    $('risk').textContent = 'Menor saldo em ' + month(pack, worst.h) + ' (' + fmt(worst.gap) + ' h). '
      + danger + ' de ' + horizon + ' mês(es) têm déficit no limite inferior do saldo. '
      + (active ? 'Mudança no mês final: ' + dec(r.fte - base.fte) + ' FTE e ' + money.format(r.cost - base.cost) + ' frente ao cenário base.' : '');
    $('forecast-info').textContent = names[kind] + ' · inferência local sobre demanda histórica. '
      + (kind === pack.winner ? 'Faixas históricas de erro, estimadas para o modelo selecionado.' : 'Faixas calibradas disponíveis para o modelo selecionado.');
    const past = plot(pack, unit, chosen, coverage);
    table($('forecast-table'), 'Pedidos por mês', ['Mês', 'Realizado', 'Modelo exibido', 'Modelo selecionado', 'Naive sazonal', 'Limite inferior', 'Limite superior'], [
      ...past.map((v, i) => [month(pack, i - 23), fmt(v), '—', '—', '—', '—', '—']),
      ...chosen.map((v, i) => {
        const seasonal = (unit === 'Todas' ? units : [unit]).reduce((total, u) => {
          const series = pack.history[u].slice(0, pack.history[u].length + v.h - 12);
          return total + series.filter(x => x != null).at(-1);
        }, 0);
        const bounds = v.interval.orders[coverage];
        return [month(pack, v.h), '—', fmt(v.orders), fmt(baseline[i].orders), fmt(seasonal), fmt(bounds?.[0]), fmt(bounds?.[1])];
      }),
    ]);
    table($('assumptions'), 'Premissas de partida por unidade', ['Unidade', 'FTE programados', 'Pedidos/h', 'Disponibilidade', 'Absenteísmo', 'Custo base/FTE', 'Teto instalado (pedidos)'],
      (unit === 'Todas' ? units : [unit]).map(u => {
        const p = pack.policy[u];
        return [u, dec(p.fte), dec(p.productivity), pct(p.availability), pct(p.absence), money.format(p.cost_fte), fmt(p.installed)];
      }));
    table($('capacity-table'), 'Capacidade e custo · por mês', ['Mês', 'Horas necessárias', 'Horas disponíveis', 'Saldo', 'FTE', 'Intervalo de FTE', 'Custo requerido', 'Custo programado'],
      scenario.map(x => [month(pack, x.h), fmt(x.hours), fmt(x.available), fmt(x.gap), dec(x.fte), x.interval.fte[coverage].map(dec).join(' – '),
        money.format(x.cost), money.format(x.staffedCost)]));
    const picked = $('case').value;
    const selected = picked === '' ? null : cases[Number(picked)];
    $('case-text').replaceChildren(...(selected ? [
      make('strong', selected[1]), make('p', selected[2]),
      make('p', 'Evidência no recorte atual · WAPE do teste de ' + pct(pack.test.find(x => x.model === pack.winner && x.unit === unit && x.h === 0)?.wape)
        + '. Projeção no mês final de ' + fmt(r.orders) + ' pedidos, com faixa de ' + fmt(oBand[0]) + ' a ' + fmt(oBand[1]) + '.'),
      make('p', selected[3]), make('p', 'Próximo passo · ' + selected[4]),
    ] : [make('p', 'Explore as premissas ou selecione um caso para ver evidências e próximos passos.')]));
    showEvaluation(pack, unit);
  }
  $('case').addEventListener('change', () => {
    const picked = $('case').value;
    if (picked !== '') {
      const item = cases[Number(picked)];
      $('unit').value = item[5];
      $('horizon').value = item[6];
      $('coverage').value = picked === '7' ? 'i95' : 'i80';
      for (const [key, input] of inputs) input.value = item[7][key] ?? defaults[key];
    }
    render();
  });
  $('reset').addEventListener('click', () => {
    $('case').value = '';
    $('shortage').value = 40; $('idle').value = 10;
    for (const [key, input] of inputs) input.value = defaults[key];
    render();
  });
  for (const id of ['unit', 'horizon', 'coverage', 'model', 'evaluation']) $(id).addEventListener('change', render);
  for (const [, input] of inputs) {
    input.addEventListener('input', render);
    input.addEventListener('change', () => {
      input.value = Math.max(Number(input.min), Math.min(Number(input.max), input.valueAsNumber || 0));
      render();
    });
  }
  $('selection').textContent = 'Seleção por WAPE médio nos horizontes 1, 3, 6 e 12 meses. '
    + Object.entries(pack.selection).map(([id, score]) => names[id] + ' ' + pct(score)).join(' · ') + '.';
  const weights = pack.models.ridge.params[0].slice(1);
  const terms = ['último mês', 'média 3 meses', 'escala normalizada', 'mês do ano anterior', 'momento recente', 'seno do mês', 'cosseno do mês', 'tempo'];
  $('explain').textContent = 'Ridge de 1 mês · coeficientes na escala normalizada: '
    + terms.map((name, i) => name + ' ' + new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 3}).format(weights[i])).join(' · ') + '.';
  $('dashboard').hidden = false;
  render();
  $('status').textContent = names[pack.winner] + ' selecionado na validação · inferência no navegador · sem envio de dados';
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 120);
  });
}

if (typeof document !== "undefined") start().catch(() => {
  $('status').textContent = 'Não foi possível carregar o laboratório. Abra a aplicação por HTTPS ou pelo servidor local.';
});
