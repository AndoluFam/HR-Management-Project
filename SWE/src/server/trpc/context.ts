/**
 * Why: tRPC context provides request-scoped data to all procedures. This is where
 * we inject dependencies like the database client, making them available throughout
 * the request lifecycle. Keeping it simple with just Prisma, but can be extended
 * with auth, logging, etc. The opts parameter is flexible to work with both
 * Next.js Pages Router and App Router (fetch adapter).
 */

import { prisma } from "@/lib/prisma";

interface ContextOptions {
  req?: {
    headers: Headers | Record<string, string | string[] | undefined>;
  };
  res?: unknown;
}

export function createContext(opts: ContextOptions = {}) {
  return {
    prisma,
    // Why: Request/Response objects available for headers, cookies, etc.
    // In App Router, req is minimal (just headers), but we keep the shape consistent.
    req: opts.req,
    res: opts.res,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;

