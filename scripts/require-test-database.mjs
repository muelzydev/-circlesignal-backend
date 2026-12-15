import 'dotenv/config'
import { safePgOptions, validateTestDatabase } from './test-db-guard.mjs'
try {const target=validateTestDatabase(process.env);safePgOptions(target,process.env);console.log(`TEST DATABASE GUARD PASS (${target.kind}).`)}
catch(error){const message=error instanceof Error?error.message:'configuration invalid';console.error(`TEST DATABASE GUARD BLOCKED: ${message}`);process.exit(2)}
