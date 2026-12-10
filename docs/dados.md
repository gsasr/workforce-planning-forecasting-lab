# Data card · Aranduva Serviços

Geração reproduzível em `lab/train.py`, seed 6142. A unidade de observação é uma unidade operacional por mês. São 336 linhas de janeiro de 2019 a dezembro de 2025 para Campinas, Recife, Curitiba e Goiânia. Nomes de cidades são rótulos para operações fictícias e não representam empresas reais.

A demanda combina nível, tendência exponencial diferenciada, sazonalidade com fase por unidade, erro autorregressivo próprio, choque compartilhado e mudanças de inclinação e nível. Eventos geram picos e quedas. A produtividade muda em momentos diferentes por unidade, enquanto a capacidade programada ajusta-se com defasagem. Saturação e limites de horas extras afetam os pedidos atendidos. Ausências e demanda têm ausentes esparsos. O gerador grava vazio no CSV e nulo em JSON. As lacunas na demanda têm imputação causal por último valor disponível nas entradas. Não recebem valores imputados na avaliação. O histórico público do agregado deixa a observação vazia quando falta uma unidade.

| Campo | Unidade e significado | Disponibilidade |
| --- | --- | --- |
| month, unit | Ano-mês e quatro unidades | Calendário conhecido |
| demand | Pedidos recebidos | Alvo futuro. Valores publicados até a origem entram no modelo |
| served | Pedidos atendidos limitados pela operação | Observado após o fechamento |
| revenue | Receita sintética em R$ | Observada após o fechamento |
| headcount, fte | Pessoas estimadas e equivalentes a tempo integral | Observados. FTE programados futuros são premissa |
| paid_hours, productive_hours | Horas pagas e produtivas regulares | Observadas. Jornada e disponibilidade futuras são premissas |
| productivity | Pedidos por hora produtiva | Observada. Nível futuro é premissa |
| absence, overtime_hours | Fração de ausência e horas extras | Observadas. Ausência futura é premissa |
| installed_orders | Capacidade física de pedidos por mês | Observada. Teto futuro é premissa |
| personnel_cost, cost_fte | Custo total observado e remuneração base por FTE em R$ | Observados. Custo por FTE futuro é premissa |
| raise_rate | Reajuste realizado | Observado. Reajuste futuro é premissa |
| season, event | Mês do ano e rótulo retrospectivo de choque ou regime | Só o calendário entra no modelo. Evento serve à análise de erros |

Abrangência exclusivamente sintética. As séries não representam comportamento de trabalhadores, normas de remuneração nem dados reais de empresas. A licença MIT cobre o código e os dados sintéticos.
