/**
 * Why: Employee router for tRPC. Provides procedures for querying employees.
 * Used by the swap UI to show a list of co-workers to swap with.
 */

import { router, publicProcedure } from "../init";

export const employeeRouter = router({
  // Why: Get all employees. Used by the swap page to show a list of co-workers
  // that the user can swap shifts with. Returns all employees ordered by name.
  getAll: publicProcedure.query(async ({ ctx }) => {
    return ctx.prisma.employee.findMany({
      orderBy: {
        name: "asc",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });
  }),
});

