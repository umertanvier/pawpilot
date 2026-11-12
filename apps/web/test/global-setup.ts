import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

const script = join(__dirname, '../../../supabase/tests/local-db.sh');

/** Starts a throwaway Postgres with all migrations for the integration tests. */
export default function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), 'pp-web-db-'));
  const url = execFileSync('bash', [script, 'start', dir, '54331'], { encoding: 'utf8' }).trim();
  project.provide('databaseUrl', url);
  return () => {
    execFileSync('bash', [script, 'stop', dir]);
  };
}

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
