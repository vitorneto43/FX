# FX

Sistema web completo de controle de estoque, obras, compras, fornecedores e custos.

## O que já funciona

- Cadastro e login com JWT.
- Primeiro usuário registrado vira administrador.
- Usuários com papéis `admin`, `manager` e `operator`.
- Clientes.
- Fornecedores.
- Produtos e estoque mínimo.
- Entradas, saídas e ajustes de estoque.
- Compras com itens e lançamento no estoque.
- Obras.
- Planejamento de materiais por obra.
- Consumo real de materiais por obra, retirando do estoque.
- Custo previsto, custo realizado e resultado por obra.
- Painel com indicadores reais.
- Banco PostgreSQL próprio.
- API Node.js/Express.
- Frontend React/TypeScript.
- Docker Compose para o PostgreSQL.

## Várias vidraçarias

- Cada cadastro cria uma vidraçaria nova, com 14 dias de teste. A equipe entra pela tela Usuários e acessos.
- Toda tabela tem `tenant_id` e regras RLS no PostgreSQL (15 ou mais novo). As rotas usam `pool`, que trabalha com o papel `fx_app` e só enxerga a vidraçaria de quem está logado. `adminPool` vê tudo: use só em login, cobrança e plataforma.
- A mudança do banco (`backend/src/lib/migrate.ts`) roda sozinha uma vez, depois dos arquivos de `backend/sql`. O que já existia vira a primeira vidraçaria.
- Tabela nova precisa de `tenant_id`, política RLS e permissão para `fx_app`, como em `migrate.ts`.
- Planos, preços e limites são editados na tela Todas as vidraçarias (`PLATFORM_ADMIN_EMAILS`). `PLATFORM_ADMIN_EMAILS` e `STRIPE_SECRET_KEY` ficam no projeto do domínio (frontend): `frontend/api/stripe.js` recebe os pedidos assinados do servidor e fala com a Stripe. Não precisa de webhook. `/health` mostra a situação da chave.

## Requisitos

- Node.js 20 ou superior.
- npm.
- Docker Desktop ou PostgreSQL 16 instalado localmente.

## 1. Iniciar o banco

Na pasta principal:

```bash
docker compose up -d
```

O PostgreSQL ficará em:

```text
postgresql://fx:fx_change_this_password@localhost:5432/fx
```

## 2. Iniciar o backend

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

API:

```text
http://localhost:3001
```

## 3. Iniciar o frontend

Em outro terminal:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Aplicação:

```text
http://localhost:5173
```

## Primeiro acesso

Abra o sistema e clique em **Cadastrar minha vidraçaria**. Quem cadastra é o administrador dela.

## Produção

Antes de publicar:

1. Troque a senha do PostgreSQL.
2. Gere um `JWT_SECRET` longo e aleatório.
3. Configure HTTPS.
4. Restrinja o CORS para o domínio real.
5. Faça backup automático do PostgreSQL.
6. Use um proxy reverso, como Nginx ou Caddy.
