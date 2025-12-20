/**
 * Why: Root router that combines all sub-routers. This is the single entry point
 * for all tRPC procedures. Keeping it flat and explicit - no clever abstractions,
 * just straightforward router composition.
 */

import { router } from "../init";
import { shiftRouter } from "./shift";
import { employeeRouter } from "./employee";

export const appRouter = router({
  shift: shiftRouter,
  employee: employeeRouter,
});

export type AppRouter = typeof appRouter;

