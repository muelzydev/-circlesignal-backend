# CircleSignal backend PostgreSQL

Use a disposable database only for integration tests. Never point `TEST_DATABASE_URL` at a production database.

## Local PostgreSQL

Create a local database named `circlesignal_test`, then put the connection string in the ignored local `.env` file:

```dotenv
TEST_DATABASE_URL=postgresql://postgres:password@localhost:5432/circlesignal_test
```

Apply schema migrations and run tests:

```powershell
npm run migrate:test
npm run test:postgres
```

The guard permits local connections only when the database name includes `test`. It rejects a target that matches the application's `DATABASE_URL` host, port, database and username.

## Dedicated Supabase test project

Use a separate Supabase project created only for tests. Copy its connection host and credentials from that project's dashboard. Keep the URL and password in local `.env`; never commit them or paste them in chat. Supabase uses the standard database name `postgres`, so opt in with all identifiers below:

```dotenv
ALLOW_SUPABASE_TEST_DATABASE=true
TEST_DATABASE_PROJECT_REF=your_test_project_ref
TEST_DATABASE_HOST=db.your_test_project_ref.supabase.co
TEST_DATABASE_URL=postgresql://postgres:URL_ENCODED_PASSWORD@db.your_test_project_ref.supabase.co:5432/postgres?sslmode=require
```

For a shared Session Pooler, copy its exact hostname and port from the test project's dashboard. Use the pooler username containing that project's reference, commonly `postgres.your_test_project_ref`:

```dotenv
ALLOW_SUPABASE_TEST_DATABASE=true
TEST_DATABASE_PROJECT_REF=your_test_project_ref
TEST_DATABASE_HOST=exact-pooler-hostname-from-dashboard
TEST_DATABASE_URL=postgresql://postgres.your_test_project_ref:URL_ENCODED_PASSWORD@exact-pooler-hostname-from-dashboard:6543/postgres?sslmode=require
```

The guard requires the explicit opt-in, a valid project reference, an exact configured hostname, the project reference in a direct connection hostname or pooler username, the standard `postgres` database and SSL. It also rejects the application database identity and the same Supabase project reference as the configured application database. Passwords may be URL encoded. Remote connections use the URL's host and port and require certificate validation.

## Results

`npm run migrate:test` validates the target before connecting, applies pending numbered migrations in order in transactions and verifies required migration records. `npm run test:postgres` validates the target before running the suite. It prints `BLOCKED` and exits nonzero when the URL is missing, malformed, mismatched or unreachable. A passed guard alone is not a test pass: the suite must report executed PostgreSQL tests.
TEST_DATABASE_CA_CERT=C:/path/to/supabase-test-ca.crt
