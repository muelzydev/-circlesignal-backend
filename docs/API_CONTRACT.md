# CircleSignal backend API contract

Base path: `/api/v1`. JSON request and response bodies use camelCase except fields explicitly documented otherwise. Authentication is `Authorization: Bearer <token>` from the Solana wallet challenge flow. IDs are UUIDs, message IDs and amounts are decimal strings, timestamps are ISO 8601 UTC. Every private circle endpoint checks current active membership. The API returns `404` for inaccessible private resources to avoid confirming their existence.

## Environment and trust boundaries

- Development: Node.js 22+, PostgreSQL 15+, `npm install`, copy `.env.example` to `.env`, set `DATABASE_URL` and a random `AUTH_JWT_SECRET`, then `npm run migrate`, `npm run dev`.
- `GET /config/public` reports configured capabilities. Never put the server database URL, JWT secret, CoinGecko key, or private RPC credentials in a frontend build.
- The database stores circle membership, messages, requests, offers, and loan terms offchain. Solana only proves a matching token transfer. No program enforces the loan terms. The service does not custody principal or user signing keys.
- The API rejects non-Devnet RPC hostnames. No test token is enabled until its address and decimals are configured and confirmed from the configured Devnet RPC.
- Market context is unavailable unless authorized CoinGecko access is expressly configured. Data is user-shared and is not a quote, oracle, repayment guarantee, or borrower ranking.
- Chat is access-controlled but not end-to-end encrypted. Do not send secrets or seed phrases.

## Common errors

```json
{"error":{"code":"INVALID_STATE","message":"Loan state does not permit this transaction."}}
```

Codes used include `AUTH_REQUIRED`, `INVALID_SESSION`, `INVALID_SIGNATURE`, `ORIGIN_NOT_ALLOWED`, `NOT_FOUND`, `OWNER_REQUIRED`, `INVALID_CURSOR`, `INVALID_MESSAGE`, `INVALID_STATE`, `UNSUPPORTED_TOKEN`, `TOKEN_NOT_CONFIGURED`, `WRONG_WALLET`, `NOT_CONFIRMED`, `TRANSACTION_FAILED`, `TRANSACTION_MISMATCH`, `DUPLICATE_SIGNATURE`, and `RPC_UNAVAILABLE`.

## Authentication

- `POST /auth/challenge` `{ "walletAddress": "<base58 public key>" }` returns `{ challenge: { walletAddress, domain, nonce, message, issuedAt, expiresAt } }`. The request `Origin` must exactly match `APP_ORIGINS`.
- `POST /auth/verify` `{ "walletAddress": "…", "nonce": "…", "signature": "<base58 Ed25519 signature>" }` returns `{ token, tokenType: "Bearer", expiresIn, member }`. Challenges are single-use after a valid signature; invalid signatures do not consume the challenge.
- `POST /auth/logout` revokes the current JWT until expiry; `GET /me` returns the verified profile.
- `PATCH /me` accepts `{ displayName?, avatarUrl? }`; avatar URLs must use HTTPS.

The signed message includes the application domain and exact origin, wallet, Solana Devnet chain label, random nonce, issue time, and five-minute expiry. The server verifies Ed25519 against the wallet public key before issuing a one-hour JWT.

## Circles and invitations

- `GET /circles` lists active memberships.
- `POST /circles` `{ name, description? }` creates a circle and owner membership.
- `GET /circles/:circleId` and `GET /circles/:circleId/members` require membership.
- `POST /circles/:circleId/invitations` (owner only) `{ expiresInHours?: 1..720, maxUses?: 1..100 }`; the plaintext code is returned once. Only a SHA-256 hash is stored.
- `POST /invitations/:inviteCode/join` consumes a valid invitation atomically and joins the authenticated wallet.

## Chat

- `GET /circles/:circleId/messages?limit=50` returns the latest messages in ascending order. Use `before=<messageId>` (or legacy `cursor`) for older history; use `after=<messageId>` to recover newer messages after reconnect. IDs are monotonic decimal strings.
- `POST /circles/:circleId/messages` `{ "clientMessageId": "<uuid>", "content": "…" }` creates a persistent message (1–4000 characters). Repeating the same clientMessageId in the same circle returns the existing message with HTTP 200 and does not create a duplicate. Sender identity comes from the bearer token.
- `GET /circles/:circleId/messages/stream` is an authenticated Server-Sent Events stream. Each `event: message` includes its message ID as the SSE id and the persisted message JSON as data. The stream sends `retry: 3000`; keepalives are comments. Browser clients should use fetch() streaming with an Authorization header because native EventSource cannot set bearer headers. On reconnect call `GET /circles/:circleId/messages?after=<lastMessageId>` and merge by message ID; this recovers messages missed during disconnects and suppresses notification duplicates. The stream closes if membership is revoked or the connection is backpressured.

## Lending

- `GET /circles/:circleId/loan-requests` lists active requests.
- `POST /circles/:circleId/loan-requests` `{ amountRaw, tokenMint, mintDecimals, dueAt, description? }`. Amount is a positive integer base-unit string. Only the confirmed, configured Devnet mint is accepted.
- `GET /loan-requests/:requestId` reads a member-visible request.
- `POST /loan-requests/:requestId/cancel` is borrower-only and cancels requests still in REQUESTED or OFFERED, rejecting pending offers.
- `POST /loan-requests/:requestId/offers` `{ amountRaw, proposedDueAt }`. Active circle members other than the borrower can make one offer per request. Offer amount may not exceed request amount.
- `GET /loan-requests/:requestId/offers` is borrower-only.
- `POST /offers/:offerId/accept` is borrower-only and atomically selects one lender; the other pending offers are rejected. Returns a loan in `ACCEPTED` status.
- `GET /loans/:loanId` returns a circle-visible loan. `derivedStatus` is `OVERDUE` only when status is `FUNDED` and due time has passed.
- `GET /me/loans?role=borrower|lender|either&status=ACCEPTED|FUNDED|REPAID|CANCELLED&limit=50&cursor=…` lists the authenticated member's loans. `role` and `status` are optional; `limit` is 1–100. The response is `{ loans, nextCursor }`; pass `nextCursor` as `cursor` to fetch the next page. Without a role filter, loans for either party are returned.
- Request states: `REQUESTED`, `OFFERED`, `ACCEPTED`, `CANCELLED`, `EXPIRED`. New requests expire 14 days after creation. `expires_at <= server UTC now()` is expired; expired requests cannot receive or accept offers. Accepting an offer before expiry creates the loan and locks in a funding intent; the request deadline no longer invalidates that already accepted loan, avoiding an unrecorded direct transfer when wallet signing or confirmation is delayed. Funding verification is serialized by locking the loan row and succeeds only from `ACCEPTED`; repayment succeeds only from `FUNDED`. Duplicate signatures are rejected by the unique transaction signature constraint, and conditional state updates prevent repeated funding or repayment. Passport counts are computed from `REPAID` loan rows and update only after verified on-chain repayment. Loan states: `ACCEPTED`, `FUNDED`, `REPAID`, `CANCELLED`. Interest is not supported.

## Devnet transfers

- `POST /loans/:loanId/funding/transaction` (selected lender) and `POST /loans/:loanId/repayment/transaction` (borrower) return a prepared transfer recipe: `cluster`, `rpcUrl`, `fromWallet`, `toWallet`, `mint`, `decimals`, `amountRaw`, `memo`, `instructions`. The client creates a checked SPL Token `TransferChecked` plus Memo instruction and asks the user's connected wallet to sign/send; the server never signs.
- Memo must be `CircleSignal:<loan UUID>:FUNDING` or `CircleSignal:<loan UUID>:REPAYMENT`.
- After submission, `POST /loans/:loanId/{funding|repayment}/verify` `{ signature }` makes the backend independently request the transaction from Devnet at `confirmed` commitment, then checks execution success, exact mint, sender, recipient, base units, decimals, memo, state and replay. Only this verification changes loan state. Verified repayment is the source for the passport counts.
- Client-supplied transaction verification results are ignored. No unsigned serialized transaction is returned by the current implementation; the backend returns the exact recipe for the client to build using Solana Kit and a wallet signer.

## Passport and market context

- `GET /members/:memberId/passport?circleId=…` returns circle membership and counts derived from verified loan rows; profiles cannot edit these counts.
- `GET /market-context` fetches normalized CoinGecko market information for the configured `COINGECKO_MARKET_COIN_ID` (default `solana`): CoinGecko identity, USD price, market cap, 24-hour volume/range/change, provider update timestamp and server fetch timestamp. The default `solana` CoinGecko ID describes native SOL market data, not the configured SPL settlement mint; it never reads wallet balances. Requires a server-side key and `COINGECKO_ACCESS_AUTHORIZED=true`; otherwise it returns HTTP 503 `not_configured` with no fabricated data.
- `POST /market-context/share` `{ "circleId": "<uuid>", "loanRequestId": "<uuid>" }` is the explicit borrower consent action. It fetches/uses fresh server-side CoinGecko data and upserts one disclosed snapshot for that request. Only the request borrower can share it; a failed provider call does not create a disclosure.
- `GET /circles/:circleId/market-context?loanRequestId=<uuid>` returns only disclosed snapshots to active circle members. Nonmembers receive 404. Data is not a credit score, proof of available funds, borrower ranking, or guarantee of repayment.
- CoinGecko attribution must accompany display: “Market data by CoinGecko.” Display provider timestamp and stale status. Required disclaimer: “Market information is not a credit score, proof of available funds or a guarantee of repayment.”
## Status codes

`200` read/update, `201` created, `204` logout, `400` invalid input, `401` missing/invalid auth, `403` authenticated but not permitted, `404` absent or private resource, `409` state/replay conflict, `422` chain transaction invalid, `429` rate limit, `503` dependency not configured/unavailable, `500` unexpected server error.
