/**
 * Why: Home page demonstrating tRPC usage in a Server Component. Shows how to
 * fetch data server-side using the tRPC client. Displays shifts from the database.
 */

import { trpcServer } from "@/lib/trpc/server";
import ShiftClient from "./_components/ShiftClient";

export default async function HomePage() {
  // Why: Server-side data fetching. This runs on the server, so no loading states needed.
  // The data is fetched once during SSR and passed to the client component.
  // Using the server caller avoids HTTP overhead and provides direct type-safe access.
  const initialShifts = await trpcServer.shift.getAll();

  return (
    <main style={{ padding: "2rem", maxWidth: "1200px", margin: "0 auto" }}>
      <h1>SWE App</h1>
      <p>Production-grade Next.js + tRPC + Prisma</p>
      
      <section style={{ marginTop: "2rem" }}>
        <h2>Shifts</h2>
        <ShiftClient initialData={initialShifts} />
      </section>
    </main>
  );
}

