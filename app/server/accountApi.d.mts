import type { Connect } from 'vite';

export function createAccountApi(options: {
  dbPath: string;
  seedUsers?: Array<Record<string, unknown>>;
  seedCredentials?: Array<{ email: string; password: string }>;
}): { api: Connect.NextHandleFunction; db: unknown };
