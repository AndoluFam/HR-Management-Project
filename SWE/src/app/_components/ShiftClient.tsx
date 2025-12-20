/**
 * Why: Client component for displaying shifts. Uses tRPC React hooks for
 * real-time data fetching and updates. Shows shift IDs and start times
 * as requested, with room for expansion.
 */

"use client";

import { trpc } from "@/lib/trpc/react";
import type { Shift } from "@prisma/client";

interface ShiftClientProps {
  initialData: Shift[];
}

export default function ShiftClient({ initialData }: ShiftClientProps) {
  // Why: tRPC React hook for queries. Automatically handles loading, error, and data states.
  // The initialData prop ensures we have data immediately (from SSR) while refetching happens.
  const { data, isLoading } = trpc.shift.getAll.useQuery(undefined, {
    initialData,
    refetchOnMount: false,
  });

  if (isLoading && !data) {
    return <p>Loading shifts...</p>;
  }

  if (!data || data.length === 0) {
    return <p>No shifts found.</p>;
  }

  return (
    <div style={{ marginTop: "1rem" }}>
      <ul style={{ listStyle: "none", padding: 0 }}>
        {data.map((shift) => (
          <li
            key={shift.id}
            style={{
              padding: "1rem",
              marginBottom: "0.5rem",
              background: "#f9f9f9",
              borderRadius: "4px",
            }}
          >
            <div>
              <strong>ID:</strong> {shift.id}
            </div>
            <div>
              <strong>Start Time:</strong>{" "}
              {new Date(shift.startTime).toLocaleString()}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

