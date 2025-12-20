/**
 * Why: tRPC initialization. This creates the base router with superjson for
 * serialization (handles Dates, Maps, Sets, etc.) and Zod for runtime validation.
 * All routers extend from this base, ensuring consistent error handling and type safety.
 */

import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import type { Context } from "./context";

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

