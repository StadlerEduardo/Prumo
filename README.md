<div align="center">

# 🧭 Prumo

### Saiba quanto dá para gastar hoje — e quanto da sua renda futura já tem dono.

O Prumo transforma extrato bancário em decisão: calcula o seu **teto diário seguro**, mostra o **efeito bola de neve das parcelas** antes de você passar o cartão e encontra as **assinaturas que você esqueceu** de cancelar.

[![Next.js](https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61dafb)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-SQLite-c5f74f?style=flat-square&logo=drizzle&logoColor=black)](https://orm.drizzle.team/)
[![License](https://img.shields.io/badge/licença-MIT-blue?style=flat-square)](LICENSE)
[![Status](https://img.shields.io/badge/status-MVP-0a7d5a?style=flat-square)](#-roadmap)

[Funcionalidades](#-funcionalidades) · [Como funciona](#-como-funciona) · [Começando](#-começando) · [Arquitetura](#-arquitetura) · [API](#-api) · [Roadmap](#-roadmap)

<br />

<img src="docs/screenshots/hero.png" alt="Painel do Prumo com o teto diário, o radar de recorrências e o simulador de lançamentos" width="900" />

</div>

---

## Por que o Prumo?

Apps de finanças costumam responder **"quanto eu gastei?"**. O Prumo responde à pergunta que importa no dia a dia: **"quanto eu ainda posso gastar sem me enrolar?"**

Para isso, ele trabalha em **regime de caixa**: uma compra de R$ 1.200 em 6x no cartão não é uma saída de R$ 1.200 hoje, e sim R$ 200 em cada uma das próximas seis faturas. Contas fixas que ainda vão vencer, faturas do cartão e parcelas já assumidas entram na conta antes de o Prumo dizer quanto sobra para hoje.

---

## ✨ Funcionalidades

### 🎯 Seu Prumo Hoje — o teto diário dinâmico

O saldo livre até o fim do mês (já descontando contas fixas, faturas e parcelas que ainda vencem) dividido pelos dias que faltam. Um selo mostra o status na hora: **No prumo**, **Atenção ao ritmo** ou **Orçamento estourado**.

### ❄️ Bola de neve de parcelamentos

Linha do tempo de 6 a 12 meses com o total de parcelas já assumidas em cada fatura e o **percentual da renda comprometida**. No simulador, digite uma compra parcelada e veja na hora como ela empilha sobre as faturas que você já tem.

<div align="center">
<img src="docs/screenshots/simulator.png" alt="Simulador mostrando uma compra de R$ 3.600 em 10x: 80 horas de trabalho e o impacto nas próximas faturas" width="420" />
</div>

### ⏳ Horas de vida

Informe quanto vale a sua hora de trabalho e o Prumo converte cada compra simulada em **horas e minutos de trabalho**. Um celular de R$ 3.600 deixa de ser "10x de R$ 360" e passa a ser "80 horas da sua vida".

### 📡 Radar de assinaturas e inflação pessoal

Detecta cobranças recorrentes no histórico, soma o **custo anual das assinaturas**, aponta as pequenas e antigas que você pode ter esquecido e avisa quando alguma conta **subiu acima da média dos últimos 3 meses**, calculando a sua inflação pessoal.

### ✉️ Envelopes com regra 50-30-20

Limite mensal por categoria, com uma barra de progresso comparada ao dia do mês: se a barra passa do marcador de "hoje", você está gastando mais rápido do que o mês anda. Um resumo mostra a divisão entre Necessidades (50%), Desejos (30%) e Futuro (20%).

### 📥 Importação de extratos `.csv` e `.ofx`

Arraste o arquivo exportado do banco e revise antes de salvar. O Prumo reconhece **Nubank** (fatura e conta), **Inter**, CSV genérico e **OFX**, sugere categorias por palavra-chave (`IFOOD`, `UBER`, `SPOTIFY`, `PIX`...), marca lançamentos repetidos e evita contar o pagamento da fatura em dobro.

<div align="center">
<img src="docs/screenshots/import.png" alt="Pré-visualização da importação de uma fatura Nubank com categorias sugeridas" width="760" />
</div>

### 🙈 Modo privacidade

Um toque no ícone de olho troca todos os valores por `R$ •••••` — útil para abrir o app em público ou compartilhar a tela. A preferência fica salva no navegador.

<div align="center">
<img src="docs/screenshots/mobile-dark.png" alt="Card Seu Prumo Hoje no celular, tema escuro" width="300" />
&nbsp;&nbsp;
<img src="docs/screenshots/mobile-private.png" alt="O mesmo card com o modo privacidade ativado" width="300" />
<br /><sub>Mobile-first, com tema escuro automático e modo privacidade.</sub>
</div>

---

## 🧮 Como funciona

Toda a lógica financeira vive em [`lib/finance.ts`](lib/finance.ts): funções puras, sem acesso a banco nem relógio implícito, que rodam tanto no servidor quanto no navegador (o simulador reutiliza o mesmo cálculo de parcelas).

**Teto diário**

```text
saldo livre projetado = saldo atual − (faturas + parcelas + contas fixas que ainda vencem no mês)
teto diário           = saldo livre projetado ÷ dias restantes (contando hoje)
```

| Status | Quando |
| :--- | :--- |
| 🟢 No prumo | teto diário acima do limiar configurado (padrão R$ 50) |
| 🟡 Atenção ao ritmo | teto diário abaixo do limiar |
| 🔴 Orçamento estourado | as contas que ainda vencem já superam o saldo |

**Cartão de crédito** — compras a partir do dia de fechamento caem na fatura seguinte; cada parcela é registrada na data de vencimento da sua fatura (caixa), mantendo a data da compra (competência).

**Recorrências** — mesma origem em pelo menos 2 meses distintos, no máximo ~1 cobrança por mês, valores estáveis (variação ≤ 35%) e cobrança recente. Contas marcadas como fixas sempre entram.

**Deduplicação na importação** — pelo identificador do banco (`FITID` do OFX, `Identificador` do Nubank) ou por impressão digital de data + valor + descrição. Parcelas importadas recebem ids determinísticos, então a "Parcela 3/10" do mês que vem não duplica a que já foi projetada.

---

## 🚀 Começando

**Pré-requisitos:** Node.js 20+ e npm.

```bash
git clone https://github.com/StadlerEduardo/Prumo.git
```

```bash
cd Prumo
```

```bash
npm install
```

```bash
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000). Na primeira consulta o banco SQLite é criado em `data/prumo.db`, as migrações são aplicadas e um histórico de demonstração de ~4 meses é carregado — o painel já abre com dados para explorar.

| Comando | O que faz |
| :--- | :--- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm run db:generate` | Gera uma nova migração após alterar `lib/schema.ts` |
| `npm run db:studio` | Abre o Drizzle Studio para inspecionar o banco |

> 💡 Para recomeçar do zero, apague a pasta `data/`. Para usar outro arquivo de banco, defina `DATABASE_PATH`.

## 🔒 Segurança

- **Senha de acesso:** defina `PRUMO_BASIC_AUTH="usuario:senha-forte"` (veja [`.env.example`](.env.example)) para exigir login em todo o app e na API. Sem ela, o Prumo fica aberto e deve rodar só em `localhost`. **Obrigatório antes de publicar.**
- **CSRF:** rotas que alteram dados recusam requisições de outros sites (`Sec-Fetch-Site` / `Origin`) e exigem `Content-Type` correto.
- **Validação no servidor:** valores entre R$ 0,01 e R$ 1 bilhão, datas entre 2000 e 2100, parcelas de 1 a 48, categorias de uma lista fixa; campos desconhecidos são ignorados.
- **Limites de tamanho:** uploads de até 5 MB e lotes de até 5.000 linhas, com o corpo lido em partes e abortado ao passar do limite.
- **Cabeçalhos:** Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` e `Cache-Control: no-store` na API.
- **Banco:** consultas parametrizadas pelo Drizzle (sem SQL montado com texto) e arquivo SQLite fora do controle de versão.
- **Segredos:** `.env*` está no `.gitignore`; nunca commite credenciais reais, nem em `.env.example`.

---

## 🏗 Arquitetura

```mermaid
flowchart LR
  UI["Interface<br/>(React 19 · Tailwind 4)"] -->|fetch| API["Route Handlers<br/>app/api/*"]
  API --> FIN["lib/finance.ts<br/>motor financeiro puro"]
  API --> IMP["lib/import.ts<br/>parsers CSV / OFX"]
  API --> STORE["lib/store.ts<br/>repositórios"]
  STORE --> DB[("SQLite<br/>Drizzle ORM")]
  UI -.->|mesmas funções no navegador| FIN
```

```text
prumo/
├── app/
│   ├── api/
│   │   ├── forecast/route.ts            # Bola de neve de parcelas e saldo projetado
│   │   ├── settings/route.ts            # Valor da hora, cartão e envelopes
│   │   ├── summary/route.ts             # Teto diário, envelopes e radar
│   │   └── transactions/
│   │       ├── route.ts                 # CRUD de lançamentos (com parcelamento)
│   │       └── import/route.ts          # Importação de extratos em lote
│   ├── components/
│   │   ├── DailyAllowanceCard.tsx       # "Seu Prumo Hoje"
│   │   ├── Forecast.tsx                 # Linha do tempo de parcelas e fluxo de caixa
│   │   ├── ImportModal.tsx              # Upload com pré-visualização
│   │   ├── PrivacyProvider.tsx          # Modo privacidade global
│   │   └── Simulator.tsx                # Lançamentos, horas de vida e simulação
│   ├── layout.tsx
│   └── page.tsx                         # Painel
├── lib/
│   ├── finance.ts                       # Regras de negócio (puras)
│   ├── import.ts                        # Leitura de extratos brasileiros
│   ├── schema.ts                        # Schema Drizzle
│   └── store.ts                         # Conexão, repositórios e dados de demonstração
└── drizzle/                             # Migrações SQL geradas
```

**Decisões de projeto**

- **Centavos inteiros no banco** para eliminar erros de ponto flutuante.
- **Datas como strings ISO** (`AAAA-MM-DD`) e "hoje" calculado no fuso de São Paulo, independente do servidor.
- **Lógica financeira sem efeitos colaterais**, fácil de testar e reaproveitar no cliente.
- **Escrita em lote em uma única transação**, com `ON CONFLICT DO NOTHING` garantindo a deduplicação no próprio banco.

---

## 🔌 API

Todas as rotas respondem `{ data, steps }`, em que `steps` descreve o que o servidor fez — o painel exibe esses passos num console ao vivo.

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/api/summary` | Saldo, teto diário, contas pendentes do mês, envelopes 50-30-20 e radar de recorrências. Aceita `?date=AAAA-MM-DD`. |
| `GET` | `/api/forecast` | Parcelas por mês (6–12 meses), % da renda e saldo projetado. Aceita `?months=` e simulação com `?simAmount=&simInstallments=`. |
| `GET` | `/api/transactions` | Lista os lançamentos, incluindo parcelas futuras (`?scope=realized` para só o que já aconteceu). |
| `POST` | `/api/transactions` | Cria um lançamento. No cartão, gera uma linha por parcela. |
| `DELETE` | `/api/transactions?id=` | Remove um lançamento ou a compra parcelada inteira (`&scope=single\|group`). |
| `POST` | `/api/transactions/import` | `multipart/form-data` com `file` → pré-visualização; JSON `{ rows }` → confirma e grava. |
| `GET` / `PUT` | `/api/settings` | Valor da hora, limiar do teto diário, fechamento/vencimento do cartão e envelopes. |

<details>
<summary><b>Exemplo: compra parcelada no cartão</b></summary>

```bash
curl -X POST http://localhost:3000/api/transactions \
  -H "Content-Type: application/json" \
  -d '{"description":"Notebook","amount":4200,"type":"out","category":"Compras","paymentMethod":"credit_card","installments":10}'
```

</details>

<details>
<summary><b>Exemplo: simular uma compra na linha do tempo</b></summary>

```bash
curl "http://localhost:3000/api/forecast?simAmount=1200&simInstallments=6"
```

</details>

---

## 🗺 Roadmap

- [x] Banco persistente com Drizzle ORM (SQLite)
- [x] Teto diário dinâmico, envelopes 50-30-20 e bola de neve de parcelas
- [x] Radar de assinaturas e inflação pessoal
- [x] Importação de extratos CSV e OFX com deduplicação
- [x] Modo privacidade e tema claro/escuro automático
- [ ] Testes automatizados do motor financeiro e dos parsers
- [ ] Tela para editar envelopes e configurações
- [ ] Autenticação e múltiplos usuários
- [ ] Suporte a PostgreSQL para deploy em nuvem
- [ ] Exportação de relatórios (CSV / PDF)

---

## 🤝 Contribuindo

Contribuições são bem-vindas! Abra uma *issue* para discutir ideias ou envie um *pull request*:

1. Faça um fork do projeto
2. Crie uma branch: `git checkout -b feature/minha-ideia`
3. Faça commit das alterações: `git commit -m "feat: minha ideia"`
4. Envie a branch: `git push origin feature/minha-ideia`
5. Abra um pull request

Ao mexer nas regras de cálculo, mantenha `lib/finance.ts` livre de acesso a banco ou rede.

---

## 📄 Licença

Distribuído sob a licença MIT. Veja o arquivo [`LICENSE`](LICENSE) para mais detalhes.

<div align="center">
<br />
Feito por <strong>Eduardo Henrique Stadler</strong>
</div>
