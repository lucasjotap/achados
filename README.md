# 🔥 Deals: Caçador de Promoções & Disparador para WhatsApp

Aplicação completa para **encontrar as melhores promoções da internet**, monitorar o **histórico de preço real** e **disparar ofertas formatadas para grupos de WhatsApp** diretamente pelo painel web ou de forma automatizada.

O projeto foi construído tomando como base o [sistema-de-achadinhos](https://github.com/goul4rt/sistema-de-achadinhos), expandido com um serviço dedicado de automação do WhatsApp em JavaScript (Baileys) e uma interface moderna e intuitiva de disparo em 1 clique.

---

## 🚀 Principais Funcionalidades

### 🛒 Caçador de Promoções (Backend Deals)
* **Fontes Ativas:**
  * **Promobit (Comunidade):** Coleta centenas de ofertas reais a cada ciclo (Amazon, Mercado Livre, Magalu, Shopee, Kabum, etc.), **sem necessidade de chaves de API**.
  * **Shopee Afiliados:** Busca ativa oficial via GraphQL com seu link de afiliado (`SHOPEE_APP_ID` e `SHOPEE_SECRET`).
  * **AliExpress Afiliados:** Busca ativa oficial via API com preço em BRL e link de afiliado (`ALIEXPRESS_APP_KEY` e `ALIEXPRESS_APP_SECRET`).
* **Score de Promoção Real (0 a 100):** Avalia se o desconto é verídico calculando a mediana histórica de 90 dias, menor preço histórico e detecção de preços inflados antes de descontos.
* **Listas de Filtro Inteligentes:** Defina listas por nicho (e.g. "Games", "Casa", "Smartphones"), palavras-chave obrigatórias, termos excluídos, preço mín/máx e desconto percentual.

### 📱 Integração com WhatsApp (Baileys + Web UI)
* **Zero Overhead de Navegador:** Utiliza `@whiskeysockets/baileys` (comunicação direta via WebSockets com os servidores do WhatsApp Web), sem precisar de Chromium ou Puppeteer pesado.
* **Pareamento Direto na Interface:** Acesse `/whatsapp`, escaneie o QR Code gerado ao vivo na tela pelo seu celular e a sessão fica salva permanentemente.
* **Detecção Automática de Grupos:** O sistema lista todos os grupos do seu WhatsApp com contagem de membros e permite configurar regras por grupo.
* **Disparo em 1 Clique na UI:**
  * Em qualquer oferta ou achado, clique no botão **📱 WhatsApp**.
  * Abre uma janela modal com a imagem do produto, seleção dos grupos de destino e **preview editável da mensagem** com emojis, formatação em negrito, preço original riscado e link.
  * **Opção 1:** 🚀 *Disparar via Bot* (envia a foto e legenda para os grupos instantaneamente em segundo plano).
  * **Opção 2:** 🌐 *Abrir no WhatsApp Web* (gera o link `api.whatsapp.com/send` caso prefira enviar manualmente pelo seu próprio navegador).
  * **Opção 3:** 📋 *Copiar Texto* (copia a mensagem formatada para a área de transferência).
* **Disparo Automático Anti-Ban:** Ative o disparo automático nas listas de filtro com taxa limite configurável (rate limit para evitar spam e suspensão de conta).

---

## 🛠️ Arquitetura do Projeto

```
dealer/
├── backend/                  # Motor de promoções em Python FastAPI
│   ├── deals/
│   │   ├── collector.py      # Coleta cíclica nas fontes
│   │   ├── pipeline.py       # Ingestão, score, deduplicação e entrega
│   │   ├── whatsapp_client.py# Cliente HTTP conectando ao serviço de WhatsApp
│   │   ├── rules.py          # Regras de listas e cálculo de score
│   │   ├── models.py         # SQLAlchemy: Product, PricePoint, Watchlist, Match, WhatsAppGroup
│   │   ├── api.py            # Endpoints REST (/api/matches, /api/whatsapp/...)
│   │   ├── web.py            # Rotas do painel web
│   │   ├── templates/        # Telas Jinja2 (ofertas, listas, achados, whatsapp)
│   │   └── static/           # CSS moderno e JS com controle do modal de disparo
│   └── tests/                # Testes automatizados (pytest)
├── whatsapp-service/         # Microserviço em Node.js (Baileys)
│   ├── index.js              # Servidor Express + Baileys socket na porta 3001
│   ├── package.json          # @whiskeysockets/baileys, qrcode, express, pino
│   └── auth_info_baileys/    # Credenciais da sessão do WhatsApp (persistente)
├── start.sh                  # Script para subir ambos os serviços juntos
├── docker-compose.yml        # Subida em containers Docker
└── README.md
```

---

## ⚡ Como Rodar o Projeto

### Opção 1: Via Script Local (`start.sh`)

Certifique-se de ter **Python 3.10+** e **Node.js 18+** instalados:

```bash
# Conceda permissão e execute:
./start.sh
```

O script cuidará de:
1. Iniciar o serviço WhatsApp (Node.js) na porta `3001`.
2. Iniciar o backend Deals (FastAPI) na porta `8000`.

Acesse no navegador:
* **Painel de Ofertas:** [http://localhost:8000](http://localhost:8000)
* **Pareamento do WhatsApp:** [http://localhost:8000/whatsapp](http://localhost:8000/whatsapp)
* **Achados (Matches):** [http://localhost:8000/achados](http://localhost:8000/achados)
* **Documentação Swagger:** [http://localhost:8000/docs](http://localhost:8000/docs)

---

### Opção 2: Via Docker Compose

```bash
docker compose up -d
```

Os dados do SQLite (`./data`) e a sessão do WhatsApp (`./whatsapp-service/auth_info_baileys`) são preservados em volumes locais.

---

## 📱 Passo a Passo: Conectando o WhatsApp

1. Inicie a aplicação e abra [http://localhost:8000/whatsapp](http://localhost:8000/whatsapp).
2. Se não houver sessão ativa, um **QR Code** será exibido na tela.
3. No seu celular:
   * Abra o WhatsApp > **Configurações / Menu (três pontos)**.
   * Toque em **Aparelhos Conectados** > **Conectar Aparelho**.
   * Aponte a câmera para o QR Code na tela.
4. O painel reconhece a conexão automaticamente, exibe o status **🟢 Conectado** e lista todos os seus grupos do WhatsApp.
5. Agora, na lista de ofertas ou achados, basta clicar em **📱 WhatsApp** em qualquer produto para disparar!

---

## 🧪 Executando os Testes

O projeto conta com suíte de testes unitários e de integração:

```bash
PYTHONPATH=backend .venv/bin/pytest backend/tests
```

---

## ⚙️ Variáveis de Ambiente (`.env`)

Copie o `.env.example` para `.env` se desejar customizar:

| Variável | Padrão | Descrição |
|---|---|---|
| `DATABASE_URL` | `sqlite:///data/deals.db` | Caminho do banco SQLite ou URL Postgres |
| `COLLECT_INTERVAL_MINUTES` | `10` | Intervalo em minutos da coleta automática |
| `PROMOBIT_ENABLED` | `true` | Ativa raspador do Promobit (sem chaves) |
| `PROMOBIT_PAGES` | `4` | Número de páginas lidas por coleta |
| `SHOPEE_APP_ID` | `""` | App ID oficial da API Shopee Afiliados |
| `SHOPEE_SECRET` | `""` | Secret oficial da API Shopee Afiliados |
| `ALIEXPRESS_APP_KEY` | `""` | App Key oficial do AliExpress Afiliados |
| `ALIEXPRESS_APP_SECRET` | `""` | App Secret oficial do AliExpress Afiliados |
| `WHATSAPP_SERVICE_URL` | `http://localhost:3001` | URL do microserviço Node.js Baileys |
| `WHATSAPP_AUTO_SEND` | `false` | Habilita disparo automático global |
| `WHATSAPP_MIN_SCORE` | `40.0` | Score mínimo para disparo automático |
| `WHATSAPP_RATE_LIMIT_SECONDS` | `60` | Tempo mínimo de espera entre envios no mesmo grupo |
