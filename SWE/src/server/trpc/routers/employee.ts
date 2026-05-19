/**
 * Why: Employee router for tRPC. Provides procedures for querying employees.
 * Used by the swap UI to show a list of co-workers to swap with.
 */

import { router, publicProcedure } from "../init";

// Why: In-memory cache for employee list to reduce database load.
// The employee list is relatively static and frequently accessed by the swap UI.
// Using a simple cache with a TTL of 5 minutes.
interface EmployeeSummary {
  id: string;
  name: string;
  email: string;
  role: string;
}

let cachedEmployeesPromise: Promise<EmployeeSummary[]> | null = null;
let lastFetchTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes in milliseconds

export const employeeRouter = router({
  // Why: Get all employees. Used by the swap page to show a list of co-workers
  // that the user can swap shifts with. Returns all employees ordered by name.
  getAll: publicProcedure.query(async ({ ctx }): Promise<EmployeeSummary[]> => {
    const now = Date.now();

    // Why: Return cached promise if it's still fresh to handle concurrent requests
    if (cachedEmployeesPromise && now - lastFetchTime < CACHE_TTL) {
      return cachedEmployeesPromise;
    }

    // Why: Fetch from database if cache is empty or expired
    // We cache the promise itself to handle multiple concurrent requests gracefully.
    lastFetchTime = now;
    cachedEmployeesPromise = ctx.prisma.employee.findMany({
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

    // Why: If the fetch fails, clear the cache so the next request can retry
    cachedEmployeesPromise.catch(() => {
      cachedEmployeesPromise = null;
      lastFetchTime = 0;
    });

    return cachedEmployeesPromise;
  }),
});

