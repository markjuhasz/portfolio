/**
 * BullMQ / ioredis options for Redis Cloud (redis.io) and local Redis.
 * Set `REDIS_TLS=true` when the provider requires TLS (typical for Redis Cloud public endpoints).
 */
export function getBullmqRedisConnection(): {
  host: string;
  port: number;
  password?: string;
  tls?: Record<string, never>;
} {
  const host = process.env.REDIS_HOST ?? "127.0.0.1";
  const port = Number(process.env.REDIS_PORT ?? "6379");
  const password = process.env.REDIS_PASSWORD?.trim();
  const tlsEnv = process.env.REDIS_TLS?.toLowerCase().trim();
  const useTls =
    tlsEnv === "1" ||
    tlsEnv === "true" ||
    tlsEnv === "yes" ||
    process.env.REDIS_URL?.trim().toLowerCase().startsWith("rediss://");

  return {
    host,
    port,
    ...(password ? { password } : {}),
    ...(useTls ? { tls: {} } : {})
  };
}
