<div align="center">

# 🧭 Prumo

**Saiba para onde vai cada real, sem abrir uma planilha.**

Plataforma web de gestão financeira para pequenas empresas — reunindo entradas, saídas, categorização e fluxo de caixa em tempo real.

[![Next.js](https://img.shields.io/badge/Next.js-15.1-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.0-20232a?style=for-the-badge&logo=react&logoColor=61dafb)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06b6d4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Status](https://img.shields.io/badge/Status-MVP_%2F_Em_Desenvolvimento-0a7d5a?style=for-the-badge)](#)

[Funcionalidades](#-funcionalidades) • [Arquitetura](#-arquitetura-e-estrutura) • [API](#-rotas-da-api) • [Como Executar](#-como-executar-localmente) • [Roadmap](#-roadmap)

</div>

---

## 📖 Sobre o Projeto

O **Prumo** nasceu com o objetivo de simplificar o controle financeiro de pequenas empresas, substituindo planilhas complexas por uma interface direta, rápida e transparente.

Na versão atual (MVP), o projeto conta com uma landing page funcional e um **Simulador Interativo** conectado a uma API REST em Node.js/Next.js, permitindo registrar e remover movimentações financeiras enquanto exibe em tempo real o log de execução e latência do servidor.

> 💡 **Nota:** *Adicione aqui futuramente uma captura de tela ou GIF da aplicação rodando (`![Preview](./public/preview.png)`).*

---

## ✨ Funcionalidades

- **📊 Resumo Financeiro em Tempo Real:** Cálculo automático de **Saldo**, **Entradas** e **Saídas** em BRL (`R$`).
- **💸 Lançamentos Categorizados:** Registro e exclusão de transações divididas nas categorias `Vendas`, `Fornecedores`, `Pessoal`, `Impostos` e `Marketing`.
- **🖥️ Monitor de Requisições (Server Log):** Painel estilo terminal integrado à interface que exibe método HTTP, rota, status, tempo de resposta (`ms`) e cada etapa processada pelo back-end.
- **🌓 Suporte Nativo a Tema Claro e Escuro:** Paleta adaptativa baseada nas preferências do sistema (`prefers-color-scheme`) com design tokens personalizados no Tailwind v4.
- **✅ Validação de Dados no Back-end:** Tratamento de entradas, formatação monetária e mensagens de erro claras para o usuário.

---

## 🛠 Tecnologias Utilizadas

- **[Next.js 15](https://nextjs.org/)** (App Router & Route Handlers)
- **[React 19](https://react.dev/)**
- **[TypeScript 5](https://www.typescriptlang.org/)**
- **[Tailwind CSS v4](https://tailwindcss.com/)** (`@tailwindcss/postcss`)
- **[Google Fonts](https://fonts.google.com/)** (`Bricolage Grotesque` & `Instrument Sans`)

---

## 📂 Arquitetura e Estrutura

```text
prumo/
├── app/
│   ├── api/
│   │   ├── summary/
│   │   │   └── route.ts        # Endpoint GET para cálculo de entradas, saídas e saldo
│   │   └── transactions/
│   │       └── route.ts        # Endpoints GET, POST e DELETE de transações
│   ├── components/
│   │   └── Simulator.tsx       # Interface interativa de lançamentos + console de logs
│   ├── globals.css             # Tokens de tema (Light/Dark) e configurações Tailwind v4
│   ├── layout.tsx              # Configuração de fontes, metadados e estrutura base
│   └── page.tsx                # Landing page principal (Hero, Recursos e CTA)
├── lib/
│   └── store.ts                # Tipagens, armazenamento em memória e helpers de resposta
├── package.json
├── postcss.config.mjs
└── tsconfig.json
```

---

## 🔌 Rotas da API

A aplicação expõe endpoints REST internos que retornam os dados solicitados acompanhados de um array `steps` descrevendo o processamento no servidor:

| Método | Rota | Descrição | Corpo / Parâmetros |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/transactions` | Lista todos os lançamentos (do mais recente ao mais antigo). | — |
| `POST` | `/api/transactions` | Cria um lançamento; no cartão, gera uma linha por parcela no vencimento de cada fatura. | `{ description, amount, type, category, paymentMethod?, installments?, date?, isRecurring? }` |
| `DELETE` | `/api/transactions` | Remove um lançamento (ou a compra parcelada inteira). | `?id=<uuid>&scope=group\|single` |
| `GET` | `/api/summary` | Saldo (regime de caixa), teto diário "Seu Prumo Hoje", contas pendentes do mês, envelopes 50-30-20 e radar de assinaturas / inflação pessoal. | Query opcional: `?date=AAAA-MM-DD` |
| `GET` | `/api/forecast` | "Bola de neve" de parcelas (6–12 meses, % da renda) e saldo projetado por mês. | `?months=`, simulação `?simAmount=&simInstallments=` |
| `POST` | `/api/transactions/import` | Importa extratos `.csv`/`.ofx` (Nubank, Inter, genérico): pré-visualização com categorias sugeridas e duplicados marcados; confirmação em lote. | `multipart` com `file` (prévia) ou JSON `{ rows }` (confirmação) |
| `GET`/`PUT` | `/api/settings` | Valor da hora, limiar de alerta do teto diário, dias de fechamento/vencimento do cartão e envelopes por categoria. | `{ hourlyRate, dailyAlertThreshold, cardClosingDay, cardDueDay, budgets: [...] }` |

---

## 🚀 Como Executar Localmente

### Pré-requisitos

- **Node.js** `v18.18+` (recomendado `v20+`)
- Gerenciador de pacotes (`npm`, `yarn`, `pnpm` ou `bun`)

### Passo a passo

1. **Clone o repositório:**
   ```bash
   git clone [https://github.com/SEU-USUARIO/prumo.git](https://github.com/SEU-USUARIO/prumo.git)
   cd prumo
   ```

2. **Instale as dependências:**
   ```bash
   npm install
   ```

3. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```

4. **Acesse no navegador:**
   Abra [http://localhost:3000](http://localhost:3000) para visualizar a aplicação.

> 💾 **Persistência de dados:** os dados ficam em SQLite (`data/prumo.db`, ou `DATABASE_PATH`) via **Drizzle ORM** (`lib/schema.ts`). As migrações em `drizzle/` são aplicadas automaticamente na primeira consulta e um banco vazio recebe dados de demonstração. Depois de alterar o schema, rode `npm run db:generate`. Apague `data/` para recomeçar.

---

## 🗺 Roadmap

Acompanhe as próximas evoluções planejadas para o **Prumo**:

- [x] Estrutura base com Next.js 15, TypeScript e Tailwind CSS v4
- [x] Simulador financeiro com logs de execução em tempo real
- [x] Tema escuro/claro automático
- [x] Banco persistente com Drizzle ORM (SQLite)
- [x] Teto diário, envelopes 50-30-20, bola de neve de parcelas, radar de assinaturas e importação CSV/OFX
- [x] Modo privacidade
- [ ] Autenticação de usuários e controle multi-empresa
- [x] Projeção de fluxo de caixa para 12 meses
- [ ] Exportação de relatórios e pacote contábil (CSV / PDF)
- [ ] Filtros por período, categoria e busca textual

---

## 🤝 Contribuição

Contribuições, sugestões e *issues* são muito bem-vindas!

1. Faça um *Fork* do projeto
2. Crie uma branch para sua feature (`git checkout -b feature/nova-funcionalidade`)
3. Faça o commit das suas alterações (`git commit -m 'feat: adiciona nova funcionalidade'`)
4. Envie para o repositório remoto (`git push origin feature/nova-funcionalidade`)
5. Abra um **Pull Request**

---

## 📄 Licença

Este projeto está sob a licença **MIT** — sinta-se à vontade para usar, modificar e distribuir. *(Adicione um arquivo `LICENSE` caso deseje formalizar).*

---

<div align="center">
  Desenvolvido por <strong>Eduardo Henrique Stadler</strong>
</div>
