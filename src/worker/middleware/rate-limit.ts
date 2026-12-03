import { createMiddleware } from "hono/factory";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function rateLimit(options: { windowMs: number; maxRequests: number; keyPrefix: string }) {
  return createMiddleware(async (c, next) => {
    // Em testes automatizados podemos desabilitar se header específico não interferir,
    // mas mantemos limite generoso para fluxos legítimos (ex: 60 req/min).
    const ip =
      c.req.header("cf-connecting-ip") ||
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
      "local";
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();

    const current = buckets.get(key);
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      await next();
      return;
    }

    if (current.count >= options.maxRequests) {
      const retryAfterSec = Math.ceil((current.resetAt - now) / 1000);
      c.header("Retry-After", String(retryAfterSec));
      return c.json(
        {
          error: "Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.",
        },
        429,
      );
    }

    current.count += 1;
    await next();
  });
}

export function clearRateLimitBuckets() {
  buckets.clear();
}
