# Protocolo temporal e evidência

## Separação cronológica

Índices começando em zero, de janeiro de 2019 a dezembro de 2025. Cada origem é o último mês fechado. O treino usa apenas exemplos cujo alvo já foi observado no corte. As origens de seleção vão de 35 a 43 (dez/2021 a ago/2022), com alvos até 55 (ago/2023). As janelas de treino são expansivas. A calibração usa origens 55 a 70 com alvos entre 56 e 71 (set/2023 a dez/2024). A avaliação final usa treino fixo até 71, origens móveis 71 a 82 e alvos entre 72 e 83 (jan–dez/2025). Nas origens posteriores, o replay usa históricos já fechados sem atualizar os pesos supervisionados. No artefato servido, os candidatos supervisionados são ajustados até 83 e o modelo escolhido e a calibração permanecem os mesmos.

A imputação da entrada leva a última observação disponível. O alvo ausente é omitido. A escala de cada linha usa somente os 12 meses anteriores conhecidos. O calendário é determinístico. Nenhuma transformação global, sinal econômico futuro, coluna de resultado operacional ou evento retrospectivo entra no fit. O teste automatizado altera o futuro sem afetar o treino. As unidades são combinadas depois da previsão, e o teste de cobertura do total exige observação conjunta. O split não é aleatório.

## Comparação de modelos

WAPE = soma dos erros absolutos ÷ soma dos valores absolutos observados. MAE e RMSE estão em pedidos. MASE divide cada erro absoluto pela média histórica de diferenças absolutas entre meses sazonalmente equivalentes, calculada por unidade e origem. Viés = média de previsto menos realizado. Denominadores nulos ou abaixo de 1e-9 não produzem uma razão. O painel mostra resultados por unidade e horizonte. A coluna final consolidada reúne 117 previsões unidade–origem–horizonte, com observações mensais repetidas entre horizontes. Ela não é o WAPE calculado sobre volumes mensais somados.

| Candidato | Seleção, média WAPE por horizonte | WAPE teste | MAE teste | RMSE teste | MASE teste | Viés teste |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Naive | 14,58% | 14,47% | 1.222 | 1.519 | 1,27 | −351 |
| Naive sazonal | **12,17%** | 13,23% | 1.118 | 1.473 | 1,21 | −515 |
| Média móvel | 15,48% | 12,98% | 1.097 | 1.371 | 1,14 | −206 |
| Tendência | 32,27% | 19,41% | 1.640 | 2.132 | 1,71 | −570 |
| Ridge | 17,40% | 13,35% | 1.128 | 1.414 | 1,18 | +274 |
| Gradient boosting | 14,87% | 12,82% | 1.083 | 1.329 | 1,14 | +304 |

Critério prévio: menor média de WAPE nos quatro horizontes, com preferência pela regra mais simples dentro de 1% relativo do menor valor. O naive sazonal teve MASE 0,916 na seleção. Boosting e média móvel superaram o modelo selecionado em alguns recortes do teste, incluindo o WAPE consolidado. A vantagem do boosting, 0,41 p.p., não foi usada para trocar a escolha. A tendência extrapolou ruído, sobretudo em 12 meses. A referência sazonal subestimou Recife em cerca de 1.553 pedidos por previsão e apresentou WAPE de 18,91% nessa unidade. Campinas teve WAPE de 9,84%, Curitiba 11,18% e Goiânia 14,80%. Em 1, 3, 6 e 12 meses, os WAPEs do selecionado foram 14,53%, 14,19%, 10,08% e 10,48%, com tamanhos 47, 39, 27 e 4. O horizonte de 12 meses no teste tem apenas uma origem.

Como referências diretas, manter o último FTE realizado teve MAE de 0,71 FTE e WAPE de 3,98%. Manter o último custo observado teve MAE de R$ 12.815 e WAPE de 7,05%. São previsões do nível realizado e programado, que pode ficar estável mesmo com déficit. As fórmulas de cenário calculam a necessidade operacional e o custo para atendê-la, alvos diferentes de pessoal e custo realizados.

## Incerteza e choques

Vetores de resíduos assinados por horizonte são normalizados pela escala conhecida na origem. Usam-se apenas origens de calibração com as quatro unidades observadas no alvo. São 14 vetores em um mês, 9 em seis meses e 4 em 12 meses. Intervalos centrais são quantis empíricos interpolados, sem hipótese de normalidade e sem garantia conformal. O interval score penaliza largura mais violações escaladas por 2/α. Dependência temporal e mudança de regime reduzem a inferência que se pode fazer com poucas origens.

| Recorte em teste | N | Cobertura 80% | Cobertura 95% | Largura média 80% / 95% | Score médio 80% / 95% |
| --- | ---: | ---: | ---: | ---: | ---: |
| Total em 1 mês | 11 | 63,6% | 81,8% | 8.230 / 11.279 | 18.213 / 35.531 |
| Total em 3 meses | 9 | 55,6% | 66,7% | 8.211 / 11.342 | 20.842 / 42.243 |
| Total em 6 meses | 6 | 66,7% | 66,7% | 8.670 / 11.899 | 19.584 / 46.148 |
| Total em 12 meses | 1 | 100,0% | 100,0% | 10.727 / 12.337 | 10.727 / 12.337 |
| Total, horizontes juntos | 27 | 63,0% | 74,1% | 8.414 / 11.477 | 19.117 / 39.269 |
| Campinas | 30 | 30,0% | 56,7% | 2.514 / 4.465 | 8.571 / 18.366 |
| Recife | 30 | 86,7% | 93,3% | 2.727 / 3.474 | 3.551 / 5.237 |
| Curitiba | 30 | 63,3% | 100,0% | 3.726 / 6.114 | 6.070 / 6.114 |
| Goiânia | 27 | 40,7% | 40,7% | 1.754 / 2.149 | 4.715 / 11.624 |
| Unidade-mês de choque | 28 | 32,1% | 57,1% | 2.639 / 4.042 | 10.726 / 22.682 |
| Unidade-mês sem choque | 89 | 62,9% | 78,7% | 2.724 / 4.117 | 4.188 / 6.407 |

## Monitoramento

Replay de um passo sem mudar o modelo. Alerta quando pelo menos oito pares estiverem na janela de três meses e WAPE superar 18% ou cobertura de 80% cair abaixo de 60%. Estes limites demonstram diagnóstico e não servem como requisito de acurácia. Sinal de produtividade quando a razão observada/premissa de seis meses cai abaixo de 85% por dois meses consecutivos. Horas usam o erro de demanda e produtividade em conjunto.

| Estresse | WAPE demanda | Cobertura 80% | Viés em horas | Janelas em alerta |
| --- | ---: | ---: | ---: | ---: |
| Teste observado | 14,53% | 63,8% | −179 | 6/11 |
| Sazonalidade alterada | 26,03% | 29,8% | −274 | 11/11 |
| Produtividade −23% | 14,53% | 63,8% | −815 | 6/11 |
| Choque de demanda +38% por três meses | 22,04% | 48,9% | −386 | 8/11 |

A perda de produtividade acionou o sinal próprio. Ela não altera diretamente o alvo do modelo de demanda e muda a conversão de pedidos para horas. Investigue alertas recorrentes ou evento operacional confirmado. Compare baseline, modelo atual e novos candidatos com novas janelas cronológicas e revise as premissas de capacidade no caso de mudança operacional. As faixas de cobertura em choques e o horizonte longo são as principais limitações.

[Previsões e resíduos por observação](../evidence/backtest-predictions.json) · [Manifesto](../evidence/manifest.json) · [Saídas do Python](../evidence/python-predictions.json)
