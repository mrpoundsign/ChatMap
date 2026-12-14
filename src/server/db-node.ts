import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SqlDb, SqlRunResult, SqlValue } from './db.js';

export class NodeSqliteAdapter implements SqlDb {
  readonly raw: DatabaseSync;

  constructor(filename: string, migrationSql?: string) {
    this.raw = new DatabaseSync(filename);
    this.raw.exec('PRAGMA journal_mode = WAL;');
    this.raw.exec('PRAGMA foreign_keys = ON;');
    if (migrationSql) {
      this.raw.exec(migrationSql);
    }
  }

  static openWithDefaultMigration(filename: string): NodeSqliteAdapter {
    const adapter = new NodeSqliteAdapter(filename);
    const migrationsDir = resolve(process.cwd(), 'migrations');
    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    adapter.raw.exec(
      `CREATE TABLE IF NOT EXISTS _migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );`,
    );

    const appliedRows = adapter.raw
      .prepare(`SELECT name FROM _migrations`)
      .all() as Array<{ name: string }>;
    const applied = new Set(appliedRows.map((r) => r.name));

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = readFileSync(resolve(migrationsDir, file), 'utf8');
      adapter.raw.exec('BEGIN;');
      try {
        adapter.raw.exec(sql);
        adapter.raw
          .prepare(`INSERT INTO _migrations (name, applied_at) VALUES (?, ?)`)
          .run(file, new Date().toISOString());
        adapter.raw.exec('COMMIT;');
      } catch (err) {
        adapter.raw.exec('ROLLBACK;');
        throw err;
      }
    }

    return adapter;
  }

  async first<T extends Record<string, unknown>>(
    sql: string,
    params: SqlValue[] = [],
  ): Promise<T | null> {
    const stmt = this.raw.prepare(sql);
    const row = stmt.get(...params) as Record<string, unknown> | undefined;
    return row ? ({ ...row } as T) : null;
  }

  async all<T extends Record<string, unknown>>(
    sql: string,
    params: SqlValue[] = [],
  ): Promise<T[]> {
    const stmt = this.raw.prepare(sql);
    const rows = stmt.all(...params) as Array<Record<string, unknown>>;
    return rows.map((row) => ({ ...row }) as T);
  }

  async run(sql: string, params: SqlValue[] = []): Promise<SqlRunResult> {
    const stmt = this.raw.prepare(sql);
    const res = stmt.run(...params);
    return { changes: Number(res.changes ?? 0) };
  }

  async exec(sql: string): Promise<void> {
    this.raw.exec(sql);
  }

  close(): void {
    this.raw.close();
  }
}
