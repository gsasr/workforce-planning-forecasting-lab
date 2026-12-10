# MLOps e arquitetura Azure de referência

## Implementado

- Treino local Python/NumPy com parâmetros fixados, seed, CSV versionado e corte cronológico reproduzível.
- Manifesto com SHA-256 de dados, artefato, versão de esquema e quantidade de resíduos. Resultados individuais de validação, calibração e teste preservados em JSON.
- Git como trilha de versões. Artefatos treinados e pesos legíveis sem desserialização executável.
- CI em GitHub Actions com testes Python, Node, reprodução da base, Playwright, axe e publicação estática a partir de `main`. O job de deploy depende da validação. Arquivos estáticos são entregues sem servidor de inferência.
- Monitoramento demonstrável com janela móvel, WAPE, cobertura observada e razão de produtividade. A promoção de modelo é uma decisão explícita após comparação fora da amostra.
- Aplicação sem contas, acesso a dados individuais, telemetria, scripts externos, chaves de API ou envio de entradas. A CSP limita scripts e conexões à mesma origem.

## Arquitetura Azure proposta

| Camada | Implementação atual | Possível implantação autorizada futuramente |
| --- | --- | --- |
| Dados | CSV versionado no Git | Azure ML Data Asset imutável sobre Blob Storage com versionamento |
| Treino | Python local e CI | Pipeline Azure Machine Learning CPU com divisão temporal, métricas e artefatos |
| Experimentos | Manifesto, hashes e JSON | MLflow com experimentos, métricas por horizonte e registro de modelos |
| Promoção | Revisão humana e versão no Git | Registro Azure ML, validação congelada e aprovação de promoção |
| Inferência | JavaScript no navegador | Manter Pages para operação estática. Endpoint gerenciado só se houvesse uma necessidade de inferência central e autorização orçamentária |
| Monitoramento | Replay local | Pontuação em batch com dados fechados, alertas de deriva e revisão por unidade |

MLflow local ofereceria uma interface de experimentos e registro, mas introduziria serviços e dependências para uma única família de dados. O manifesto e a evidência por observação já permitem rastrear os experimentos desta entrega. Nenhum workspace, endpoint, VM, assinatura, serviço Azure ou faturamento foi provisionado nesta fase. O custo incremental incorrido é R$ 0,00.

## Reprodução e promoção

Reexecute com as versões do README. O CSV deve preservar o hash. Ajustes na ordem das operações de ponto flutuante podem alterar as últimas casas dos coeficientes entre arquiteturas. A comparação das saídas deve ser numérica. Arquive a evidência da revisão com o Git SHA, CSV, manifesto, candidatos, parâmetros e logs. Após alerta sustentado, confirme completude e revisões do dado, identifique a unidade e o tipo de mudança e compare os candidatos com nova janela temporal preservada. Promova somente após decisão humana documentada, mantendo a versão anterior disponível.
