import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

/**
 * Adaptador compatível com a interface `D1Database` do Cloudflare Workers
 * rodando sobre SQLite real em memória (`better-sqlite3`) para testes de integração.
 */
export function createInMemoryD1(): D1Database {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");

  const migrationsDir = path.resolve(process.cwd(), "migrations");
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of migrationFiles) {
    const migrationSql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    sqlite.exec(migrationSql);
  }

  function buildPrepared(sql: string, boundParams: unknown[] = []) {
    const stmt = sqlite.prepare(sql);
    const isRead = /^\s*(SELECT|PRAGMA|WITH|EXPLAIN)/i.test(sql) || /\bRETURNING\b/i.test(sql);

    return {
      bind(...params: unknown[]) {
        return buildPrepared(sql, params);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const row = (stmt.get(...boundParams) as Record<string, unknown> | undefined) ?? null;
        if (!row) return null;
        if (colName) {
          return (row[colName] as T) ?? null;
        }
        return row as T;
      },
      async run() {
        const info = stmt.run(...boundParams);
        return {
          success: true,
          meta: {
            duration: 0,
            changes: info.changes,
            last_row_id: Number(info.lastInsertRowid),
            changed_db: info.changes > 0,
            size_after: 0,
            rows_read: 0,
            rows_written: info.changes,
          },
          results: [],
        };
      },
      async all<T = Record<string, unknown>>() {
        const rows = isRead ? stmt.all(...boundParams) : [];
        return {
          success: true,
          meta: {
            duration: 0,
            changes: 0,
            last_row_id: 0,
            changed_db: false,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
          },
          results: rows as T[],
        };
      },
      async raw<T = unknown[]>({ columnNames }: { columnNames?: boolean } = {}) {
        if (!isRead) {
          stmt.run(...boundParams);
          return [] as T[];
        }
        const rows = stmt.raw(true).all(...boundParams) as unknown[][];
        if (columnNames) {
          const cols = stmt.columns().map((c) => c.name);
          return [cols, ...rows] as unknown as T[];
        }
        return rows as unknown as T[];
      },
    };
  }

  return {
    prepare(sql: string) {
      return buildPrepared(sql) as unknown as D1PreparedStatement;
    },
    async batch(statements: D1PreparedStatement[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.all());
      }
      return results;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
    withSession() {
      return this as unknown as D1DatabaseSession;
    },
  } as unknown as D1Database;
}
