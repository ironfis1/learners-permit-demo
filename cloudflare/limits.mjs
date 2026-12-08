// LP6 change C (docs/build/LP6.md, docs/decisions.md D-015): every rate-limit
// count, for every copy of the Worker, in one Durable Object with SQLite
// storage, so a count outlives the copy that made it. Called by
// src/middleware/limitStore.js as LIMITS.getByName("limits").
import { DurableObject } from "cloudflare:workers";

export class Limits extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS hits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)"
    );
  }

  // One more hit on key. A row whose window has ended starts again at 1.
  hit(key, windowMs) {
    const now = Date.now();
    const row = this.sql.exec("SELECT count, reset_at FROM hits WHERE key = ?", key).toArray()[0];
    let totalHits;
    let resetTime;
    if (row && row.reset_at > now) {
      totalHits = row.count + 1;
      resetTime = row.reset_at;
      this.sql.exec("UPDATE hits SET count = ? WHERE key = ?", totalHits, key);
    } else {
      totalHits = 1;
      resetTime = now + windowMs;
      this.sql.exec(
        "INSERT INTO hits (key, count, reset_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET count = excluded.count, reset_at = excluded.reset_at",
        key,
        totalHits,
        resetTime
      );
    }
    return { totalHits, resetTime };
  }

  // One hit fewer, never below 0.
  undo(key) {
    this.sql.exec("UPDATE hits SET count = MAX(count - 1, 0) WHERE key = ?", key);
  }

  clear(key) {
    this.sql.exec("DELETE FROM hits WHERE key = ?", key);
  }
}
