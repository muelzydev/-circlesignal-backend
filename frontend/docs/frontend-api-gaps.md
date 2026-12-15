# Frontend integration status

The frontend uses the authoritative contract in `docs/API_CONTRACT.md`, `docs/openapi.yaml`, `docs/frontend-integration.md` and `src/types/api.ts`. API endpoints use the `NEXT_PUBLIC_API_BASE_URL` value with `/api/v1` exactly once. Local development is configured in the ignored `.env.local` file for `http://127.0.0.1:8787/api/v1`.

## Connected areas

- Bearer HTTP transport, common `{error:{code,message}}` errors, timeouts and 401 session clearing.
- Wallet challenge, exact-message signing through Wallet Standard `solana:signMessage`, base58 signature encoding, verification and `/me` restore.
- Circle listing, creation, member listing, one-time invite-code generation and joining by code. Email invitations and an invitations inbox are unsupported.
- Message history, older-message cursors, idempotent sends and authenticated fetch-based SSE with cursor recovery and numeric ID ordering.
- Member profile read/update and circle passport retrieval.
- Loan request and offer API adapters use the contract's raw amounts and due dates. The frontend does not model interest or installments.
- Native SOL market context and request-scoped borrower disclosure/retrieval are connected, with CoinGecko attribution and the required disclaimer.
- `/config/public` gates loan creation and transfer preparation on verified Devnet and mint capabilities.

## Current limitations

- The checked-in backend environment has no verified `SOLANA_TEST_MINT`; its public config must keep new loan requests and transfers disabled.
- The frontend has not completed local TransferChecked/Memo transaction construction and wallet `signAndSendTransaction`. No transaction is marked successful from a wallet signature.
- Local API/browser verification could not run when the backend failed to bind its configured database address. Frontend dependency installation also stopped because registry requests returned `EACCES`; production build and complete typecheck therefore remain unverified.
- CoinGecko access depends on the backend's authorized server-side configuration. A missing provider produces an unavailable state and no fabricated values.
- Disclosed market context cannot currently be revoked because the backend has no revoke endpoint.