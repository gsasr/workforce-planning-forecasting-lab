# Meridian Studio
## Especificação preliminar · versão 0.1 · 22 de dezembro de 2026

**Decisão proposta.** Quanto de capacidade reservar para o mês escolhido quando uma falta custa mais do que a ociosidade? O responsável por Operações propõe uma reserva, Finanças questiona o custo e RH registra a recomendação. A direção pode aceitar o cenário, devolver para revisão ou recusar. Nenhuma deliberação movimenta pessoas.

**Estado.** Proposta de integração. Os três estudos abaixo funcionam de forma independente. Ainda não há produto integrado, conexão com sistemas empresariais ou autorização de uso operacional.

## 1. Evidências que motivam o desenho

### Aranduva · custo do erro

[Explorar capacidade](https://gsasr.github.io/workforce-planning-forecasting-lab/#decisao) · [Regra](../site/app.mjs) · [Testes](../tests/engine.test.mjs)

Hipótese ilustrativa de R$ 40 por pedido em falta e R$ 10 por capacidade ociosa equivalente a um pedido. Perdas médias por mês de teste no consolidado fictício, em reais arredondados. Cada linha tem previsões e meses próprios. Evitar somar as linhas.

| Horizonte | Meses válidos | Previsão pontual | Quantil de custo | Mudança na perda |
|---|---:|---:|---:|---:|
| 1 mês | 11 | 144.545 | 74.475 | −70.069 |
| 3 meses | 9 | 144.754 | 85.018 | −59.737 |
| 6 meses | 6 | 60.005 | 78.108 | +18.103 |
| 12 meses | 1 | 126.840 | 87.812 | −39.028 |

Diferenças calculadas antes do arredondamento. Com seis meses de antecedência, manter a referência como comparação obrigatória. Em doze meses há um único ponto de teste. Dados de 2025 já examinados, sem validação independente de uma política nova.

A faixa alternativa de 80% em seis meses cobre 6/6 contra 4/6 da faixa original. A largura média cresce de 8.670 para 16.076 pedidos. A cobertura isolada esconderia a perda de precisão. Com nove erros, a faixa alternativa de 95% exigiria o décimo erro ordenado. Exibir insuficiência de amostra.

### Aurora · rentabilidade e nível de serviço

[Reproduzir a matriz](https://gsasr.github.io/human-capital-business-simulator/) · Selecione ganho de produtividade e meta de 98%. Em cada mercado, compare o plano à base desse mesmo mercado. Só duas de nove combinações melhoram o resultado anual e alcançam a meta. Com ganho de 9%, o resultado varia em −R$ 2.220 no mercado retraído, +R$ 443.940 na referência e +R$ 755.328 na expansão. Na expansão, o atendimento fica em 92,6%. A matriz não atribui probabilidades aos cenários.

### Lume · interpretação e cálculo

[Consultar os testes](https://github.com/gsasr/people-analytics-ai-copilot/blob/main/tests/copilot.test.mjs) · Conferir cinco unidades em dois anos, com custo bruto e reduções de 0%, 12,5% e 100%. A referência usa diretamente os salários de saída e a hipótese de três meses. Oito solicitações que exigem recusa ou esclarecimento são testadas sem sugestão e com cada uma das seis intenções possíveis. Os 96 controles adicionais são regressões, separados das 60 perguntas originais.

## 2. Recorte do primeiro protótipo

**Meridian S.A.** Uma empresa fictícia nova, uma unidade piloto, um serviço e uma decisão mensal. Gerar uma série própria de 84 meses, com semente e versão fixas. Reaproveitar funções e métodos. Nunca juntar os saldos de Aurora, Aranduva e Lume. Sem dados pessoais, fórmulas privadas da ValoraLab ou dados de clientes.

| Etapa | Pergunta | Saída verificável |
|---|---|---|
| Diagnóstico | O que mudou na margem? | Ponte entre volume, preço, custo variável, folha e programa, com período comparável |
| Previsão | Qual demanda é plausível? | Referência sazonal, faixa, cobertura, largura, tamanho da amostra e alerta por horizonte |
| Capacidade | Quanto custa errar? | Previsão, quantil econômico e teto operacional na mesma unidade |
| Cenários | O plano entrega serviço e margem? | Base e alternativas com diferenças, pior caso e hipóteses editáveis |
| Revisão | Quem responde pela escolha? | Decisão humana, justificativa, versão e condições para revisão |
| Retorno | O que aconteceu depois? | Comparação do previsto com o realizado sintético, sem reescrever a decisão anterior |

### Contrato mínimo

| Registro | Campos obrigatórios | Regra |
|---|---|---|
| Série | empresa, unidade, mês, versão, pedidos, atendidos, receita, custos e horas | Chave única por versão, unidade e mês. Ausência explícita difere de zero |
| Operação | pedidos por hora, horas pagas por FTE, disponibilidade, ausência e teto instalado | Produtividade e horas positivas. Taxas entre 0 e 1. Bloquear denominador zero |
| Cenário | origem, horizonte, custo de falta, custo de sobra, meta, ganho, custo do programa e versão do motor | Horizonte de 1, 3, 6 ou 12 meses. Custos marginais positivos. Meta entre 0% e 100% |
| Parecer | cenário, referência, diferença, evidências, papel, status, data e justificativa | Alterar premissa cria versão em rascunho. Impedir aprovação da própria proposta |

Exemplo ilustrativo de entrada para validação local, sem previsão embutida.

```json
{
  "company": "MERIDIAN", "unit": "U01", "origin": "2025-12", "horizon": 6,
  "seriesVersion": "synthetic-01", "engineVersion": "prototype-01",
  "shortageCents": 4000, "idleCents": 1000, "serviceTarget": 0.98,
  "productivityGain": 0.09, "monthlyProgramCents": 1250000,
  "setupCents": 7200000, "status": "draft"
}
```

### Fluxo e controle

Rascunho → cálculo conferido → pendente de revisão → aceito, devolvido ou recusado. Aceite registra apenas uma recomendação simulada. O revisor precisa ver base, pior cenário, origem dos números e conflito com a meta. Em modo local os papéis são simulados. Separação real de identidades é pré-requisito para uso externo.

## 3. Registros de decisão de arquitetura

### ADR 01 · Quantil econômico e comparação obrigatória · aplicado no Workforce

Minimizar a média de custo de falta × máximo(demanda − capacidade, 0) + custo de sobra × máximo(capacidade − demanda, 0). Selecionar o primeiro valor da distribuição empírica acumulada que alcance falta ÷ (falta + sobra). Custos constantes e capacidade divisível são hipóteses. Na visão consolidada supõe-se que recursos podem ser compartilhados. Não converter o resultado automaticamente em contratações. No Meridian, limitar pelo teto instalado e mostrar demanda residual. Separar custo de oportunidade de custo contábil para evitar descontar a mesma perda duas vezes.

### ADR 02 · Calibração com limites explícitos · aplicado no Workforce

Manter o vencedor sazonal. Usar vetores de resíduos simultâneos das unidades, estimados até dezembro de 2024 e reescalados em cada origem. Para a alternativa simétrica, ordenar os desvios absolutos da previsão e usar a posição superior inteira de (n + 1) × nível nominal. Se faltar posição, não extrapolar. Reconstruir previsões de 2025 apenas com observações disponíveis na origem e omitir alvos incompletos. A dependência temporal impede prometer cobertura. Reabrir quando houver novos períodos e comparar largura e perda junto com cobertura.

### ADR 03 · Valores calculados por código · aplicado no Copilot

O modelo opcional sugere uma intenção. Escopo, autorização, cálculos e apresentação dos fatos seguem regras determinísticas. Manter a referência independente nos testes. Adotar um banco de dados adicional apenas se houver requisito de volume ou persistência comprovado.

### ADR 04 · Integração local e aprovação · proposta para o Meridian

Primeira versão em navegador, módulos JavaScript, dados estáticos e exportação local de parecer em JSON. Sem login, servidor, API paga ou execução de agentes obrigatória. Usar o [laboratório de governança](https://gsasr.github.io/hr-workflow-automation-lab/responsible.html#controle) como referência. Se uma ferramenta falhar ou faltar evidência, suspender a recomendação. Uma IA opcional poderá redigir o parecer apenas com fatos validados. Medir ganho sobre um modelo de texto simples.

## 4. Critérios para prosseguir

- Reconciliar a ponte de resultado até R$ 0,01. Usar valores sem arredondamento para a decisão. Margem com receita zero deve aparecer como indisponível.
- Testar custos invertidos, demanda nula, falta de observação, capacidade insuficiente, versão vencida, falha da ferramenta e tentativa de autoaprovação.
- Uma alteração de dados futuros não pode alterar uma previsão anterior. Mostrar o número de observações e manter visíveis resultados desfavoráveis.
- Apresentar o estudo existente a cinco decisores. Prosseguir com a integração se pelo menos quatro explicarem a tensão entre serviço e resultado e dois identificarem uma aplicação com responsável e prazo. Se a dificuldade for entendimento, revisar a demonstração antes de ampliar a arquitetura.
- Separar pedidos de consultoria dos pedidos de uso autônomo. Antes de propor SaaS, observar se pelo menos dois de três participantes voltam espontaneamente com nova hipótese em 14 dias. Esses critérios orientam um piloto exploratório.

## 5. Reprodução sem serviços externos

No Workforce, executar `node --test tests/engine.test.mjs` e `python -m http.server 8000 --directory site`. Abrir a página local, escolher todas as unidades, manter a demanda original e variar o horizonte. Para a matriz da Aurora, usar `node --test model.test.cjs` no simulador. Para a Lume, executar `node --test tests/copilot.test.mjs` e `node scripts/evaluate.mjs` no Copilot. A versão 0.1 documenta o desenho. A implementação do Meridian continua sujeita à validação.
