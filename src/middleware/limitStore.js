// LP6 change C (docs/build/LP6.md): one set of rate-limit counters for every
// copy of the Worker. On Cloudflare each copy has its own memory, so
// express-rate-limit's memory store would split every limit into many small
// counters. There, each limiter keeps its counts in the one Durable Object
// "limits" (cloudflare/limits.mjs), with the same numbers and windows. On Node,
// LP_LIMITS is not set and the memory store stays.

class DurableObjectStore {
  constructor(limiterName) {
    // The counts live outside this process, shared by every copy.
    this.localKeys = false;
    this.prefix = limiterName + ":";
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  limits() {
    return globalThis.LP_LIMITS.getByName("limits");
  }

  async increment(key) {
    const { totalHits, resetTime } = await this.limits().hit(this.prefix + key, this.windowMs);
    return { totalHits, resetTime: new Date(resetTime) };
  }

  async decrement(key) {
    await this.limits().undo(this.prefix + key);
  }

  async resetKey(key) {
    await this.limits().clear(this.prefix + key);
  }
}

// undefined (express-rate-limit's memory store) unless the Worker set LP_LIMITS.
function storeFor(limiterName) {
  if (!globalThis.LP_LIMITS) return undefined;
  return new DurableObjectStore(limiterName);
}

module.exports = { storeFor, DurableObjectStore };
