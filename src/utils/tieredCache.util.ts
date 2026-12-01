import mongoose from "mongoose";
import { ApiCacheModel } from "../models/apiCache.model.js";
import { logger } from "../config/logger.config.js";

interface L1Entry<T> {
  value: T;
  expiresAt: number;
}

const MAX_L1_ENTRIES = 600;
const l1Cache = new Map<string, L1Entry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

function setL1<T>(key: string, value: T, ttlMs: number): void {
  if (l1Cache.has(key)) {
    l1Cache.delete(key);
  } else if (l1Cache.size >= MAX_L1_ENTRIES) {
    const oldestKey = l1Cache.keys().next().value;
    if (oldestKey !== undefined) {
      l1Cache.delete(oldestKey);
    }
  }
  l1Cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getL1<T>(key: string, allowStale = false): T | undefined {
  const entry = l1Cache.get(key);
  if (!entry) return undefined;
  if (!allowStale && entry.expiresAt <= Date.now()) {
    return undefined;
  }
  // Refresh LRU recency
  l1Cache.delete(key);
  l1Cache.set(key, entry);
  return entry.value as T;
}

export interface TieredCacheOptions {
  /** Fresh TTL in milliseconds. */
  ttlMs: number;
  /** Optional L2 MongoDB persistence (recommended for expensive/rate-limited upstream calls). */
  persistL2?: boolean;
  /** Keep L2 document slightly longer for stale-on-error fallback. */
  staleGraceMs?: number;
}

/**
 * Two-tier cache (L1 bounded LRU + singleflight deduplication + optional L2 MongoDB TTL).
 * Falls back to stale L1/L2 values if the upstream fetcher throws.
 */
export async function withTieredCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: TieredCacheOptions
): Promise<T> {
  const { ttlMs, persistL2 = true, staleGraceMs = ttlMs * 3 } = options;

  const freshL1 = getL1<T>(key, false);
  if (freshL1 !== undefined) {
    return freshL1;
  }

  const existingInflight = inflightRequests.get(key);
  if (existingInflight) {
    return existingInflight as Promise<T>;
  }

  const work = (async (): Promise<T> => {
    let staleL2: T | undefined;

    if (persistL2 && mongoose.connection.readyState === 1) {
      try {
        const doc = await ApiCacheModel.findOne({ key }).lean<{
          payload: T;
          expiresAt: Date;
        }>();
        if (doc && doc.payload !== undefined) {
          const remainingMs = new Date(doc.expiresAt).getTime() - Date.now();
          if (remainingMs > staleGraceMs) {
            setL1(key, doc.payload, Math.min(ttlMs, remainingMs - staleGraceMs));
            return doc.payload;
          }
          staleL2 = doc.payload;
        }
      } catch (err) {
        logger.debug({ err, key }, "[TieredCache] L2 read skipped");
      }
    }

    try {
      const value = await fetcher();
      setL1(key, value, ttlMs);

      if (persistL2 && mongoose.connection.readyState === 1) {
        const expiresAt = new Date(Date.now() + ttlMs + staleGraceMs);
        void ApiCacheModel.updateOne(
          { key },
          { $set: { payload: value, expiresAt } },
          { upsert: true }
        ).catch((err) => {
          logger.debug({ err, key }, "[TieredCache] L2 write skipped");
        });
      }

      return value;
    } catch (err) {
      const staleL1 = getL1<T>(key, true);
      if (staleL1 !== undefined) {
        logger.warn({ key }, "[TieredCache] Serving stale L1 after upstream error");
        return staleL1;
      }
      if (staleL2 !== undefined) {
        logger.warn({ key }, "[TieredCache] Serving stale L2 after upstream error");
        setL1(key, staleL2, Math.min(30_000, ttlMs));
        return staleL2;
      }
      throw err;
    }
  })();

  inflightRequests.set(key, work);
  try {
    return await work;
  } finally {
    inflightRequests.delete(key);
  }
}
