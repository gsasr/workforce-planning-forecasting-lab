# Workforce Planning & Forecasting Lab

**Gabriel Santa Rosa · Applied AI Portfolio**  
[Português](#português) · [English](#english) · [GitHub Pages](https://gsasr.github.io/workforce-planning-forecasting-lab/)

## Português

A Aranduva Serviços é uma operação brasileira fictícia com quatro unidades e 84 meses de histórico. O laboratório estima pedidos mensais, dimensiona horas e FTE e calcula o custo de pessoal sob premissas explícitas. O horizonte vai de 1 a 12 meses. O painel inclui oito situações executivas e executa os modelos no navegador.

O naive sazonal venceu a validação. No teste final, o WAPE consolidado foi 13,23% e a série apresentou viés de subestimação. No total mensal das quatro unidades, as faixas nominais de 80% e 95% cobriram 63,0% e 74,1% das observações completas. A cobertura caiu em meses de choque. Use as faixas como evidência histórica condicionada ao modelo e às premissas.

- [Arquitetura e fórmulas](docs/arquitetura.md)
- [Data card e dicionário](docs/dados.md)
- [Model card e explicabilidade](docs/modelo.md)
- [Validação, comparação e monitoramento](docs/validacao.md)
- [MLOps, reprodução e Azure](docs/mlops.md)
- [Escopo, independência e relação com o Copilot](docs/diferenciacao.md)
- [Desktop](evidence/desktop.png) · [Mobile](evidence/mobile.png) · [Vídeo demonstrativo](evidence/demonstracao.webm)

## English

Aranduva Serviços is a fictional Brazilian business with four operating units and 84 months of monthly data. The lab forecasts orders, converts demand into productive hours and required FTEs, and estimates personnel costs under explicit assumptions. The dashboard runs model inference locally in the browser and includes eight executive cases.

Seasonal naive won validation. Its overall held-out WAPE was 13.23%, with a downward bias. For the total across four units, the nominal 80% and 95% bands captured 63.0% and 74.1% of complete holdout observations. Coverage weakened during shocks. The model supports aggregate planning and uses synthetic data only.

### Reproduce / Reproduzir

Use Python 3.14, Node 24 and Chromium. To run the dashboard without training, serve the committed `site` directory.

```sh
python -m pip install -r requirements.txt
python lab/train.py
python -m unittest discover -s tests
npm install
npm test
npx playwright install chromium
npm run test:browser
python -m http.server 8000 --directory site
```

Open `http://localhost:8000/`. The model runner and scenario controls have zero runtime dependencies. [MIT License](LICENSE).
