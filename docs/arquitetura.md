# Arquitetura

```text
Gerador seed 6142 → CSV mensal → cortes temporais → treino, calibração, replay de teste
                                             ↓
          JSON com pesos, tocos, histórico e vetores de erro → JavaScript estático
                                                                         ↓
              pedidos previstos → horas produtivas / FTE → custo de pessoal
```

## Demanda

Cada unidade tem série própria. Ridge e gradient boosting aprendem em painel sobre alvos normalizados pela média móvel retrospectiva da unidade, um modelo direto por passo de 1 a 12 meses. Baselines usam só o histórico da unidade. O consolidado soma as previsões por unidade. O app reavalia as fórmulas e pesos exportados. Os valores Python de referência ficam fora do aplicativo.

## Capacidade

- Horas requeridas = pedidos do cenário ÷ produtividade (pedidos por hora produtiva).
- Horas por FTE = 160 × disponibilidade operacional × (1 − absenteísmo).
- FTE requeridos = horas requeridas ÷ horas por FTE. FTE é unidade de planejamento contínua.
- Horas disponíveis = mínimo entre horas dos FTE programados e teto físico em pedidos ÷ produtividade.
- Saldo = horas disponíveis − horas requeridas. O consolidado aritmético pode compensar déficits entre unidades mesmo quando não há recursos transferíveis.
- O volume acima do teto físico continua sendo demanda. Aumentar FTE sem rever o teto não elimina o gargalo. Horas extras históricas constam no CSV e o cenário base assume jornada regular, sem prêmio de horas extras.

## Economia e incerteza

Custo requerido = FTE requeridos × custo base por FTE × (1 + reajuste) × (1 + variação de custo) × 1,38. Custo programado usa FTE programados. O fator 1,38 é uma premissa fictícia que representa encargos e benefícios agregados. Variações salariais ocorrem no início do cenário e permanecem durante o horizonte. Custos históricos incluem horas extras e são usados apenas nas referências diretas.

Cada vetor de erro é amostrado como uma observação inteira por origem e horizonte, preservando a dependência transversal observada entre unidades. Depois da correção de escala, cada demanda é truncada em zero, passa pelas mesmas fórmulas e é somada entre unidades antes da quantilização. O saldo é uma função decrescente da demanda e seus quantis são calculados após essa transformação. A faixa vale mês a mês. A dependência entre meses não foi estimada e os limites mensais não devem ser somados para formar um intervalo anual. Produtividade, horas, remuneração, risco paramétrico e riscos não modelados não recebem distribuições.

Os FTE programados, a produtividade, a ausência e o teto físico usam a média dos últimos seis meses. Custo base usa o último mês. Disponibilidade de 84%, jornada de 160 horas e multiplicador de 1,38 são constantes de política sintéticas.
