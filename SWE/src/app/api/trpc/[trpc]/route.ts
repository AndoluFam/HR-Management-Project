/**
 * Why: Next.js App Router API route handler for tRPC. This is the HTTP endpoint
 * that receives tRPC requests. Using the fetch adapter (not Next.js adapter) because
 * App Router uses the Web Request/Response API. The context is simplified since we
 * don't have req/res objects in the same way.
 */

import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@/server/trpc/routers/_app";
import { createContext } from "@/server/trpc/context";

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: async () => {
      // Why: Create context with minimal request info. In App Router, we only have
      // the Request object, so we adapt it to match our context shape.
      return createContext({
        req: {
          headers: req.headers,
        } as any,
        res: undefined,
      } as any);
    },
  });

export { handler as GET, handler as POST };

