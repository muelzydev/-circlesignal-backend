export class TestDatabaseGuardError extends Error { constructor(message: string); }
export type TestDatabaseTarget = {kind:'local'|'supabase';url:URL;ssl:boolean;projectRef?:string}
export function validateTestDatabase(env:NodeJS.ProcessEnv):TestDatabaseTarget
export function safePgOptions(target:TestDatabaseTarget,env?:NodeJS.ProcessEnv):{connectionString:string;ssl?:{rejectUnauthorized:boolean}}
