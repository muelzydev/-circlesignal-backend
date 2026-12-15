# Frontend API integration gaps

The authoritative `docs/API_CONTRACT.md`, `docs/openapi.yaml`, `docs/frontend-integration.md`, and `src/types/api.ts` were not present in this frontend checkout. The configured development endpoint `http://127.0.0.1:8787/api/v1` was not listening in the workspace. No endpoint paths, field names, or response structures below are assumed. Supply the latest backend repository or these documents, plus a browser-reachable development URL and CORS/session requirements.

| Feature | Missing contract | Required information |
| --- | --- | --- |
| Wallet authentication | Challenge, verification, session and logout operations | Exact request/response schemas; challenge domain, expiry and replay protection; signature encoding; session transport, expiry and revocation; Devnet verification; authorized identity. |
| Circles and invitations | List, details, create, membership, invite and acceptance operations | Exact fields and response schemas, pagination, circle-scoped roles and authorization, invitation expiry and acceptance behavior. |
| Chat and SSE | History, send and subscription operations | Exact message and sender schemas, `after` and older-history cursor formats, ordering, deduplication identity, SSE authentication, reconnect and membership-revocation behavior. |
| Lending and offers | Request, offers, acceptance and lifecycle operations | Exact fields and status schemas, amount and token representation, expiration semantics, pagination, borrower/lender authorization. |
| Funding and repayment | Prepare, submit and independently verify operations | Exact unsigned and signed transaction schemas, chain/network validation, request IDs and idempotency, transaction expiry, verification states and authorization. Wallet signatures alone must not indicate success. |
| Repayment Context | Consent, revoke and market-data operations | Exact consent scope and permissions, token and market snapshot schemas, timestamps, stale/disabled/unavailable states, disclosure and revocation behavior. |
| Passport and members | Member directory, profile and verified lifecycle statistics | Exact schemas, circle-scoped access rules, pagination, verification and unavailable states; no editable reputation statistics. |

## Current status

All backend-dependent operations remain unavailable and the existing API modules intentionally fail closed. Demo mode must be explicitly enabled and never supplies financial verification or market data. Wallet account capability is checked for the exact `solana:devnet` identifier, but that does **not** establish the wallet's currently selected network or verify a transaction; signing and financial flows remain disabled until network verification and the backend contract are implemented.

## Feature verification

UI status refers to the current partial screens or unavailable states, not completed workflows. No backend API is connected.

| Feature | UI implemented | API connected | Tested |
| --- | --- | --- | --- |
| Authentication | Wallet dialog only | No | Devnet capability helpers only; no wallet session |
| Circles | Partial; unavailable state | No | No |
| Invitations | Partial; unavailable action | No | No |
| Chat | Preview and unavailable states | No | Offline state only |
| SSE | No | No | No |
| Lending | Partial; unavailable state | No | No |
| Offers | Partial; unavailable state | No | No |
| Funding | No | No | No |
| Repayment | No | No | No |
| Repayment Context | Unavailable state and disclaimer | No | No |
| Passport | Unavailable state | No | No |
