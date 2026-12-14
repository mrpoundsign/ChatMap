export type SqlValue = string | number | null;

export interface SqlRunResult {
  changes: number;
}

export interface SqlDb {
  first<T extends Record<string, unknown>>(
    sql: string,
    params?: SqlValue[],
  ): Promise<T | null>;
  all<T extends Record<string, unknown>>(
    sql: string,
    params?: SqlValue[],
  ): Promise<T[]>;
  run(sql: string, params?: SqlValue[]): Promise<SqlRunResult>;
  exec(sql: string): Promise<void>;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results?: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  exec(query: string): Promise<unknown>;
}

export class D1Adapter implements SqlDb {
  constructor(private readonly db: D1DatabaseLike) {}

  async first<T extends Record<string, unknown>>(
    sql: string,
    params: SqlValue[] = [],
  ): Promise<T | null> {
    const stmt = this.db.prepare(sql).bind(...params);
    const row = await stmt.first<T>();
    return row ? ({ ...row } as T) : null;
  }

  async all<T extends Record<string, unknown>>(
    sql: string,
    params: SqlValue[] = [],
  ): Promise<T[]> {
    const stmt = this.db.prepare(sql).bind(...params);
    const res = await stmt.all<T>();
    return (res.results ?? []).map((row) => ({ ...row }) as T);
  }

  async run(sql: string, params: SqlValue[] = []): Promise<SqlRunResult> {
    const stmt = this.db.prepare(sql).bind(...params);
    const res = await stmt.run();
    return { changes: res.meta?.changes ?? 0 };
  }

  async exec(sql: string): Promise<void> {
    await this.db.exec(sql);
  }
}
