import IORedis from "ioredis";

type RedisConn = {
  host: string;
  port: number;
  password?: string;
  tls?: Record<string, never>;
};

function parseMaxmemoryPolicy(info: string): string {
  for (const line of info.split(/\r?\n/)) {
    if (line.startsWith("maxmemory_policy:")) {
      return line.slice("maxmemory_policy:".length).trim();
    }
  }
  return "";
}

/**
 * BullMQ warns if Redis maxmemory-policy is not `noeviction` (jobs/keys could be evicted).
 * Before creating Queues/Workers, try to set the policy via CONFIG SET (works on typical local Redis).
 * Managed providers often block CONFIG SET — configure noeviction in the dashboard instead.
 *
 * Set REDIS_SKIP_NOEVICTION_FIX=1 to skip (you will keep seeing BullMQ's warning).
 */
export async function ensureRedisNoEvictionPolicy(
  conn: RedisConn
): Promise<void> {
  if (process.env.REDIS_SKIP_NOEVICTION_FIX === "1") {
    return;
  }

  const client = new IORedis({
    host: conn.host,
    port: conn.port,
    password: conn.password,
    ...(conn.tls ? { tls: conn.tls } : {}),
    maxRetriesPerRequest: 2,
    connectTimeout: 15_000
  });

  try {
    await client.ping();
    const info = await client.info();
    const policy = parseMaxmemoryPolicy(info);
    if (!policy || policy === "noeviction") {
      return;
    }

    console.log(
      `[worker] Redis maxmemory-policy is "${policy}"; setting to noeviction (BullMQ requirement).`
    );
    try {
      await client.config("SET", "maxmemory-policy", "noeviction");
      const verify = parseMaxmemoryPolicy(await client.info());
      if (verify === "noeviction") {
        console.log("[worker] Redis maxmemory-policy is now noeviction.");
      }
    } catch (e) {
      console.warn(
        "[worker] Could not CONFIG SET maxmemory-policy noeviction (often disabled on managed Redis). " +
          "In redis.conf or your host dashboard, set: maxmemory-policy noeviction",
        e instanceof Error ? `(${e.message})` : e
      );
    }
  } finally {
    client.disconnect();
  }
}
