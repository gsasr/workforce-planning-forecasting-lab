# Model card

**Finalidade.** Estimar demanda mensal por unidade para dimensionar capacidade e custo. O produto se destina a exploração executiva de volumes agregados. Decisões individuais ficam fora do escopo.

**Seleção.** O naive sazonal usa o valor observado do mês equivalente no ano anterior. Em caso de lacuna, recua até o último valor disponível até aquele mês. Essa regra é integralmente explicável. Um salto recente pode demorar 12 meses para aparecer na referência e um choque histórico pode ser repetido.

**Candidatos.** Naive de última observação, naive sazonal, média móvel de três meses, tendência linear de seis meses, Ridge direto e gradient boosting direto com tocos. Ridge usa penalidade 0,65 sem penalizar intercepto. Boosting usa 24 tocos e taxa 0,14, com cortes de quantis 20/40/60/80 e pelo menos oito amostras por folha. Esses parâmetros foram fixados antes da execução comparativa. Séries pequenas motivaram o conjunto compacto.

**Preditores supervisionados.** Último mês, média dos três meses, razão da média dos 12 meses pela própria escala (constante absorvida no intercepto), mesmo mês do ano anterior, diferença das duas médias trimestrais, seno e cosseno calendáricos discretizados e tempo normalizado. As colunas econômicas, eventos futuros e produtividade não entram no modelo.

**Explicabilidade.** O painel mostra os coeficientes Ridge de um mês e o modelo em comparação com baselines. Os coeficientes explicam a aritmética de uma regressão regularizada em escala normalizada. As variáveis têm dependência entre si, então os coeficientes não são efeitos causais. Naive sazonal tem explicação por correspondência com o histórico. Nos tocos, a contribuição aditiva de um ramo está no artefato e pode ser rastreada até o limiar. As alterações nos controles de cenário são sensibilidades de fórmulas operacionais.

**Inferência.** JSON v1 contém coeficientes e limiares do treino, não o array de resultados do Python. O navegador usa Double, sem dependências de runtime. ONNX Runtime Web ou WebAssembly seriam adequados se os modelos exigissem um runtime maior. O modelo atual admite implementação aritmética auditável e evita carregar binários ou depender de conversores. A tolerância absoluta dos testes Python/Node/Chromium é 1e-8 pedidos nas 288 combinações de modelo, unidade e horizonte.

**Limites.** Um único ano final, quatro unidades sintéticas, regimes inventados, poucos vetores de calibração em horizonte longo, ausência de sinais comerciais, intervalos mal calibrados em choques e vulnerabilidade do modelo sazonal a tendência. Toda decisão de aplicação em uma organização real exige um protocolo novo com dados apropriados.
