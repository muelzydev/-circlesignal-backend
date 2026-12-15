# CircleSignal frontend integration V0

Set `NEXT_PUBLIC_API_BASE_URL` to a browser-reachable URL that already includes `/api/v1` (local example: `http://127.0.0.1:8787/api/v1`). The client strips a duplicate `/api/v1` suffix when joining paths. Authenticate with the wallet challenge, then send `Authorization: Bearer <token>`. The bearer token is kept in session storage and is a session credential; do not store or expose server secrets. Wallet signatures for sign-in do not approve transfers.

## Sign-in

1. `POST /auth/challenge` with `{ walletAddress }` and the configured app `Origin` header.
2. Ask the wallet to sign the returned exact `challenge.message`.
3. `POST /auth/verify` with `{ walletAddress, nonce, signature }`.
4. Keep the returned bearer token in the app's session storage and call `POST /auth/logout` when signing out.

## Chat

Load latest messages with `GET /circles/{circleId}/messages?limit=50`. Older pages use `before=<first message id>`; reconnect recovery uses `after=<last seen id>`. Send each message with a fresh UUID `clientMessageId`; retry with the same UUID after timeout to avoid duplicates. Open the authenticated SSE stream using fetch() and an Authorization header. It sends persistent message IDs and message JSON, `retry: 3000`, and keepalive comments. Reconnect after close, fetch `?after=<lastSeenId>`, and merge by message ID. The API closes connections when membership is revoked or the client is backpressured.

## Lending and Devnet

Request and amount values use base-unit integer strings. Read `GET /config/public` before showing transfer UI. Build and display the prepared `TransferChecked` and memo recipe returned by `/loans/{loanId}/{funding|repayment}/transaction`; only the selected wallet signs. Submit the returned signature to `/verify`. This is Devnet only and test tokens have no monetary value. Loan terms remain offchain records.

The authenticated member loan listing is `GET /me/loans?role=borrower|lender|either&status=ACCEPTED|FUNDED|REPAID|CANCELLED&limit=50&cursor=…`. It returns `{ loans, nextCursor }`; use the cursor for the next page. Loan offers contain only `amountRaw` and `proposedDueAt`; no interest or installment schedule is supported.

## Market context

Market data requires a server-side CoinGecko API key and the explicit `COINGECKO_ACCESS_AUTHORIZED=true` setting. Preview `GET /market-context`; borrower consent is the `POST /market-context/share` action with `{ circleId, loanRequestId }`. Only the request borrower can disclose. Active circle members read disclosed records using `GET /circles/{circleId}/market-context?loanRequestId=...`. The default `solana` CoinGecko ID returns native SOL market fields, not the configured SPL settlement mint, with CoinGecko source and timestamps. If no authorized access or provider data is available, the API returns 503 and creates no snapshot. Show the exact disclaimer: “Market information is not a credit score, proof of available funds or a guarantee of repayment.” Do not use wallet balances to rank or approve borrowers.

## Errors

Errors use `{ "error": { "code", "message" } }`. Treat 401 as sign-in required, 404 as inaccessible or missing, 409 as a state conflict, and 503 as temporarily unavailable. Do not retry transaction submission blindly; check the chain and current loan state first.
