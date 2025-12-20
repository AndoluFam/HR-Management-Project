/**
 * Why: Server-side tRPC caller. In Server Components and API routes, we don't need
 * HTTP - we can call the router directly. This provides full type safety and better
 * performance by avoiding the network layer. Use this instead of the HTTP client
 * when running on the server.
 */

import { appRouter } from "@/server/trpc/routers/_app";
import { createContext } from "@/server/trpc/context";

export const trpcServer = appRouter.createCaller(createContext());

