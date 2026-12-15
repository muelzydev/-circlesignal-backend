# CircleSignal manual Devnet demonstration procedure

This procedure uses only Solana Devnet and wallets controlled by the borrower and lender. CircleSignal never receives a seed phrase, private key or signing authority. Devnet tokens have no monetary value. Do not use mainnet or real funds.

## Current preflight

The backend's configured public RPC returned a pinned Devnet genesis hash during this sprint. `SOLANA_TEST_MINT` and `SOLANA_TEST_MINT_DECIMALS` are not configured in the inspected local environment, so lending transfer preparation is unavailable (`TOKEN_NOT_CONFIGURED`). No actual funding or repayment transaction has been verified on Devnet.

The inspected local demo `.env` targets `localhost:5432/circlesignal`. A read-only connection attempt failed with `ECONNREFUSED`, so migration `003_message_idempotency.sql` is **not verified on the demo database**. It is recorded as applied on the separate PostgreSQL test database only; that does not establish demo readiness. Before launching the demo, connect the backend to its exact dedicated, non-production database and run:

```sql
SELECT version FROM schema_migrations ORDER BY version;
```

Confirm `001_initial.sql`, `002_loan_request_expiration.sql`, and `003_message_idempotency.sql` appear in that database. Run the repository's migration process only after confirming the configured `DATABASE_URL` identifies that dedicated demo database; never point it at production.

The backend repository does not include the V0 frontend or a connected wallet. The steps below are the supported backend integration sequence for the frontend's wallet adapter.

## Create and verify a Devnet-only test mint

Use the official Solana CLI and SPL Token CLI, and use a dedicated Devnet-only issuer wallet whose key remains on its owner's device. A token created this way is a test token with no real-world monetary value. Do not use a real token mint, a Mainnet endpoint, or a Token-2022 mint: this backend currently verifies the original SPL Token Program.

1. Install the Solana CLI and SPL Token CLI from the official instructions, then check `solana --version` and `spl-token --version`.
2. From a private directory outside the repository, create a dedicated issuer keypair if needed, and configure the CLI to use it and the official Devnet RPC. Keep the keypair out of the repository and under the issuer's control:

   ```powershell
   solana-keygen new --outfile <PRIVATE_DIRECTORY>\circlesignal-devnet-issuer.json
   solana config set --keypair <PRIVATE_DIRECTORY>\circlesignal-devnet-issuer.json
   solana config set --url https://api.devnet.solana.com
   solana config get
   solana genesis-hash
   ```

   Verify that the config shows the official Devnet URL and the intended issuer public key before any signing command. The genesis hash must be one of the configured Devnet hashes. Fund only the issuer with a small amount of Devnet SOL from the official [Solana Faucet](https://faucet.solana.com). Devnet SOL is valueless; public RPC airdrops can be rate limited or unavailable.
3. Create a new six-decimal mint. The CLI prints the newly generated address; record that actual result instead of copying an address from documentation:

   ```powershell
   spl-token --url https://api.devnet.solana.com create-token --decimals 6
   ```

4. Verify the address printed by the CLI against Devnet. The following commands must show a mint account, `Decimals: 6`, and the original SPL Token Program owner `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`:

   ```powershell
   spl-token --url https://api.devnet.solana.com display <MINT_FROM_CREATE_OUTPUT>
   solana --url https://api.devnet.solana.com account <MINT_FROM_CREATE_OUTPUT>
   ```

   The account's program owner matters: the backend compares it with `SOLANA_TOKEN_PROGRAM_ID`; it also checks parsed account type and the on-chain decimals. Solana's `getAccountInfo` RPC exposes the account owner and parsed token data. See the [SPL Token CLI reference](https://solana.com/developers/docs/references/spl-token-cli) and [getAccountInfo RPC reference](https://solana.com/developers/docs/rpc/http/getaccountinfo).
5. In the ignored server `.env`, set the address actually created and verified above, and the decimals confirmed on-chain:

   ```dotenv
   SOLANA_CLUSTER=devnet
   SOLANA_RPC_URL=https://api.devnet.solana.com
   SOLANA_PUBLIC_RPC_URL=https://api.devnet.solana.com
   SOLANA_TOKEN_PROGRAM_ID=TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA
   SOLANA_TEST_MINT=<MINT_FROM_CREATE_OUTPUT>
   SOLANA_TEST_MINT_DECIMALS=6
   ```

   Keep this configuration local; do not commit `.env`. Restart the API and call `GET /api/v1/config/public`. Continue only when `cluster` is `devnet`, `rpcVerified` is `true`, `token.configured` is `true`, and the returned mint, decimals and program ID match the verified account. Those booleans mean the server checked the configured Devnet RPC and mint account; they do not mean any loan transfer has happened.
6. Create a token account for the issuer, mint a small amount of test tokens to it, and transfer test tokens to the two separately controlled borrower and lender wallets. For example, after filling in the real generated mint and wallet addresses:

   ```powershell
   spl-token --url https://api.devnet.solana.com create-account <MINT_FROM_CREATE_OUTPUT>
   spl-token --url https://api.devnet.solana.com mint <MINT_FROM_CREATE_OUTPUT> 1000
   spl-token --url https://api.devnet.solana.com transfer <MINT_FROM_CREATE_OUTPUT> 100 <LENDER_WALLET_ADDRESS> --fund-recipient
   spl-token --url https://api.devnet.solana.com transfer <MINT_FROM_CREATE_OUTPUT> 100 <BORROWER_WALLET_ADDRESS> --fund-recipient
   ```

   Use the issuer only to mint/seed valueless Devnet test tokens. Wallets must be controlled by the demo participants; never give their private keys to the issuer, backend, frontend, or Codex. CLI spelling/options can vary by installed SPL Token CLI version; use its `--help` if needed and verify final token balances on Devnet.

Solana documents that Devnet is a public testing cluster whose tokens have no monetary value; see [Solana clusters](https://solana.com/developers/docs/references/clusters) and the [token quickstart](https://solana.com/developers/docs/tokens/quickstart). Do not treat any Devnet asset as redeemable or valuable.

## V0 API transaction contract

The following is the exact shape returned by this backend after a valid test mint is configured and confirmed. Values in angle brackets are runtime values; they are not fixed addresses or signatures.

`GET /api/v1/config/public` (no auth):

```json
{
  "cluster": "devnet",
  "rpcUrl": "https://api.devnet.solana.com",
  "rpcVerified": true,
  "token": {
    "configured": true,
    "mint": "<verified Devnet mint>",
    "decimals": 6,
    "tokenProgramId": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
  },
  "capabilities": {
    "walletChallengeAuth": true,
    "circleChat": true,
    "chatRealtime": "sse",
    "lending": true,
    "solanaTransfers": true,
    "coinGecko": "live"
  }
}
```

CoinGecko capability may be `unavailable` if the provider key/access is not configured in that running environment. Do not hard-code capability values in V0; read the endpoint. Before mint configuration, the expected actual values are `token.configured=false`, token fields `null`, and `capabilities.solanaTransfers=false`.

For each funding or repayment recipe, send an authenticated `POST` with no body. For example, the selected lender calls `POST /api/v1/loans/<loanId>/funding/transaction`; the borrower calls `POST /api/v1/loans/<loanId>/repayment/transaction`. A successful response is HTTP 200:

```json
{
  "loanId": "<loan UUID>",
  "operation": "funding",
  "cluster": "devnet",
  "rpcUrl": "https://api.devnet.solana.com",
  "fromWallet": "<selected lender wallet>",
  "toWallet": "<borrower wallet>",
  "mint": "<verified Devnet mint>",
  "decimals": 6,
  "amountRaw": "<loan amount in integer base units>",
  "memo": "CircleSignal:<loan UUID>:FUNDING",
  "instructions": { "type": "SPL_TOKEN_TRANSFER_CHECKED", "includeMemo": true },
  "note": "Prepared instructions only. The connected wallet must build, review and sign the transaction. Loan terms are database records, not enforced by a Solana program."
}
```

For repayment the response has `operation: "repayment"`, `fromWallet` equal to the borrower wallet, `toWallet` equal to the selected lender wallet, and `memo` equal to `CircleSignal:<loan UUID>:REPAYMENT`. All other fields follow the same schema. V0 must construct an SPL `TransferChecked` instruction with the returned mint, decimals, base-unit amount and associated token accounts, plus the exact Memo instruction. It must display/review the details and request signing/submission only from the corresponding connected wallet. Confirm the signature on Devnet before calling the API. The backend does not return or sign a serialized transaction.

After lender/borrower wallet submission and confirmed commitment, call the matching authenticated verification endpoint with:

```http
POST /api/v1/loans/<loanId>/funding/verify
Content-Type: application/json
Authorization: Bearer <selected lender session token>
```

```json
{ "signature": "<signature returned by the lender wallet>" }
```

HTTP 200 success response (slot and signature come from the actual chain transaction):

```json
{
  "verification": { "status": "FUNDED", "slot": 123456789, "signature": "<Devnet signature>" },
  "loanStatus": "FUNDED",
  "explorerUrl": "https://explorer.solana.com/tx/<Devnet signature>?cluster=devnet"
}
```

For repayment, use `/repayment/verify`, the borrower session token and borrower wallet's signature; success has `verification.status` and `loanStatus` both `REPAID`. The numeric slot above is only a type example, not an executed transaction. The verifier fetches the transaction itself at confirmed commitment and checks success, token program, mint, sender, recipient, exact base units, decimals, memo, loan state and replay protection. A valid response must then be corroborated with `GET /api/v1/loans/<loanId>` (`FUNDED`, then `REPAID`) and `GET /api/v1/members/<borrowerId>/passport?circleId=<circleId>` (completed repayment count increases once). Errors use `{ "error": { "code": "...", "message": "..." } }`; do not treat HTTP acceptance of a wallet prompt as funding/repayment.

## Manual flow

1. Start PostgreSQL on a dedicated non-production demo database; verify migration versions there before starting the API. Call `GET /api/v1/config/public` and confirm `cluster=devnet`, `rpcVerified=true`, and `token.configured=true` before showing lending controls.
2. The borrower and lender each connect their own Devnet wallet. Complete `POST /api/v1/auth/challenge` and `POST /api/v1/auth/verify`; the configured app Origin must be sent on the challenge request. Keep the bearer tokens in the frontend session only.
3. The borrower creates a circle with `POST /api/v1/circles` and a loan request with `POST /api/v1/circles/{circleId}/loan-requests`, using the configured test mint, exact decimals, a positive base-unit `amountRaw`, and a future `dueAt`.
4. The owner invites the lender with `POST /api/v1/circles/{circleId}/invitations`; the lender joins with `POST /api/v1/invitations/{inviteCode}/join`. The lender submits an offer; the borrower accepts it before request expiration.
5. The selected lender calls `POST /api/v1/loans/{loanId}/funding/transaction`. Build the SPL Token `TransferChecked` and Memo instructions from the returned `fromWallet`, `toWallet`, `mint`, `decimals`, `amountRaw`, and `memo`. Display the transaction, ask the lender's connected wallet to sign and submit it to Devnet, then wait for confirmed commitment.
6. Submit `{ "signature": "<wallet-returned-signature>" }` to `POST /api/v1/loans/{loanId}/funding/verify`. The backend independently fetches the transaction from Devnet and validates success, mint, amount, parties, memo and loan state.
7. The borrower calls `POST /api/v1/loans/{loanId}/repayment/transaction`, builds the inverse checked transfer with its returned repayment memo, signs/submits with the borrower wallet, and calls `POST /api/v1/loans/{loanId}/repayment/verify` with the returned signature.
8. Confirm `GET /api/v1/loans/{loanId}` reports `REPAID`, then view `GET /api/v1/members/{borrowerId}/passport?circleId={circleId}` and confirm one verified repayment.

The wallet client must build instructions locally and use the connected wallet's `signAndSendTransaction`; never upload private key material. If no verified Devnet mint or wallet-held test tokens are available, stop after the public config check and present this flow as unverified. Mocked RPC tests are not live transaction evidence. The server-side loan record does not escrow tokens or enforce loan terms in a Solana program; the transfer is a direct wallet-to-wallet SPL token transfer.

For a simple six-decimal demonstration, the borrower can request `amountRaw: "1000000"` (one test token), and the lender can offer that amount. First ensure the borrower and lender each hold at least that much of the verified mint plus a small Devnet SOL fee balance. Complete the in-app challenge/verify sign-in independently for each wallet. The borrower creates a circle and then creates a request with this body:

```json
{
  "amountRaw": "1000000",
  "tokenMint": "<verified Devnet mint>",
  "mintDecimals": 6,
  "dueAt": "<future ISO-8601 timestamp>",
  "description": "Devnet demo loan"
}
```

The selected lender must be an active member of that circle; join through the circle's invitation flow if needed. The lender submits `POST /api/v1/loan-requests/<requestId>/offers` with `{"amountRaw":"1000000","proposedDueAt":"<future ISO-8601 timestamp>"}`. The borrower accepts using `POST /api/v1/offers/<offerId>/accept`. Use the returned `loan.id` for the transfer calls. Only then run the funding recipe. Check the returned `fromWallet` equals the selected lender's connected public key and `toWallet` equals the borrower's wallet. For repayment, require the borrower wallet and check those fields reverse. In both cases, V0 must check the mint, decimals and `amountRaw` against the accepted loan before building the transaction. After signing/submission, wait until the wallet's signature is confirmed on Devnet; then call backend verification. Finally refresh the loan and circle passport and compare the persisted states/counters. Never count the request, offer, transaction prompt, or a mocked RPC response as a completed transfer.
