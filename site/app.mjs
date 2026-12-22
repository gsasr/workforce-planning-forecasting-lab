import { defaults, limits, forecast } from './engine.mjs';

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

start().catch(() => {
  $('status').textContent = 'Não foi possível carregar o laboratório. Abra a aplicação por HTTPS ou pelo servidor local.';
});
