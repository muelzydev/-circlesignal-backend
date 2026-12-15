# CircleSignal backend

TypeScript/Fastify API for CircleSignal. It owns wallet authentication, circle membership, persistent messages, lending records, verified Devnet transaction state, and optional market-context disclosure. It does not provide a frontend or custody funds.

## Run locally

Requirements: Node.js 22 or newer and PostgreSQL 15 or newer. Docker is not required.

```powershell
npm install
Copy-Item .env.example .env
# Edit .env: set DATABASE_URL and a random AUTH_JWT_SECRET.
npm run migrate
npm run dev
```

The API listens at `http://127.0.0.1:8787`. V0 integration details are in [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md); OpenAPI is [`docs/openapi.yaml`](docs/openapi.yaml). Apply SQL migrations with `npm run migrate`. Do not run the API with a database credential exposed to browsers.

## Security and product boundaries

- Solana Devnet only. The configured RPC host must identify Devnet. A token is disabled until its account is fetched from that RPC and its Token Program owner and decimals match configuration. Set a verified Devnet test mint; no mint is assumed.
- Amounts cross the API as unsigned base-unit strings. Code uses BigInt; the database uses integer numeric columns. No float is used to construct or verify token amounts.
- Wallet signatures authenticate a wallet but do not authorize a token transfer. A random, expiring, single-use challenge is verified with Ed25519 before the API issues a short-lived JWT.
- Circle chat and lending requests remain private offchain records. The API checks active membership on every operation. Messages are persistent and delivered through PostgreSQL notifications + SSE. Chat is not end-to-end encrypted.
- Accepted loan terms are database state, not Solana-enforced agreements. The service never holds principal or user keys. Wallets sign their own token transfers.
- Funding/repayment changes state only after Devnet RPC reports a confirmed, successful transaction with the expected checked SPL transfer, sender, recipient, mint, decimals, raw amount and memo. Signatures are unique in the database.
- Passport totals are derived from verified loan state and are scoped to the circle. There is no universal credit score.
- CoinGecko remains disabled unless both an API key and explicit `COINGECKO_ACCESS_AUTHORIZED=true` are supplied. Wallet-balance API availability depends on the CoinGecko account plan. Missing credentials never trigger sample or fabricated market data. The endpoint caches provider responses and marks fallback data stale.
- The API uses a private PostgreSQL connection. Do not expose this database directly to browser clients. RLS policies in the migration provide defense for contexts where a non-bypass role sets `app.user_id`; API handlers independently check membership and role.

## Checks

`npm run typecheck`, `npm test`, and `npm run build`. Tests use only local cryptographic utilities and fixtures; they do not connect to a wallet, perform a token transfer, or claim a live RPC transaction.

## Current implementation limitations

- The transfer endpoint returns a wallet-independent transaction recipe rather than serialized unsigned bytes. V0 builds the SPL `TransferChecked` and Memo instructions with Solana Kit, then asks the selected user's wallet to sign and submit them.
- API tests cover pure authentication and integer-amount logic. PostgreSQL/RPC end-to-end authorization and transaction tests require a configured local Postgres database and mocked Devnet RPC; they are not represented as passing until run.
- CoinGecko's current wallet-balance endpoint is plan-restricted; live requests must not be enabled until account eligibility and organizer permission are confirmed.

## PostgreSQL lifecycle integration test

Use only the dedicated `TEST_DATABASE_URL`, a local `circlesignal_test` database or the explicitly configured Supabase test project. Run `npm run migrate:test` to validate the target and apply pending numbered migrations, then `npm run test:postgres`. Invalid or unreachable configuration blocks the command; skipped tests are not reported as a pass.

See [docs/postgresql-testing.md](docs/postgresql-testing.md) for setup, TLS requirements and commands.

## Supabase CA certificate

For a remote test project, set `TEST_DATABASE_CA_CERT=C:/path/to/supabase-test-ca.crt` in the ignored local `.env` file. The certificate must be a PEM CA file downloaded from that same dedicated test project. Do not commit it. Both `migrate:test` and `test:postgres` load this CA into PostgreSQL TLS with `rejectUnauthorized: true` and hostname verification enabled. The SSL parameters in the connection URL are validated by the guard and then removed before driver parsing so `pg-connection-string` cannot override the explicit TLS CA configuration.




## Hackathon demo configuration

See [docs/devnet-demo.md](docs/devnet-demo.md) for the wallet-controlled transfer procedure. The default COINGECKO_MARKET_COIN_ID=solana reports native SOL market context (not the SPL settlement mint). Keep the CoinGecko API key server-side and set COINGECKO_ACCESS_AUTHORIZED=true only when the account is authorized. Chat POSTs require a clientMessageId UUID; retries must reuse that ID. Apply pending migrations before starting the backend; use npm run migrate:test only for the guarded dedicated test database.
