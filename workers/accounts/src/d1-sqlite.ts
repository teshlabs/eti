import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { D1Like, D1Statement } from "./index";

/**
 * A stand-in for D1 over Node's built-in SQLite, for tests only. D1 is SQLite, so the real SQL in
 * index.ts and the real migration run here unchanged. A batch runs in one transaction, as in D1.
 */
export function sqliteD1(migrationPaths: string[]): D1Like & { raw: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const path of migrationPaths) db.exec(readFileSync(path, "utf8"));
  type Value = null | number | bigint | string | Uint8Array;
  const statement = (sql: string, values: Value[] = []): D1Statement => ({
    bind: (...more: unknown[]) => statement(sql, [...values, ...(more.map((v) => (v === undefined ? null : v)) as Value[])]),
    first: async <T>() => (db.prepare(sql).get(...values) as T | undefined) ?? null,
    all: async <T>() => ({ results: db.prepare(sql).all(...values) as T[] }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
  });
  return {
    raw: db,
    prepare: (sql) => statement(sql),
    batch: async (statements) => {
      db.exec("BEGIN");
      try {
        const out: unknown[] = [];
        for (const s of statements) out.push(await s.run());
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
