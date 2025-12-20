/**
 * Why: Swap page for selecting shifts to give away. Reads JWT token from URL,
 * verifies it to identify the employee, then displays their future shifts.
 * When a shift is selected, creates a swap request via tRPC mutation.
 */

import { verifySwapToken } from "@/utils/tokens";
import { redirect } from "next/navigation";
import SwapClient from "./_components/SwapClient";

interface SwapPageProps {
  searchParams: Promise<{ token?: string }>;
}

/**
 * Why: Server component that verifies token and passes employee ID to client component.
 * Token verification happens server-side for security. If token is invalid, redirects
 * to error page. Client component handles the interactive UI and tRPC calls.
 */
export default async function SwapPage({ searchParams }: SwapPageProps) {
  const params = await searchParams;
  const token = params.token;

  if (!token) {
    redirect("/swap/error?reason=missing_token");
  }

  let employeeId: string;
  let employeeName: string;

  try {
    // Why: Verify token and extract employee ID
    const payload = verifySwapToken(token);
    employeeId = payload.employeeId;

    // Why: Fetch employee details for display
    const { prisma } = await import("@/lib/prisma");
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
    });

    if (!employee) {
      redirect("/swap/error?reason=employee_not_found");
    }

    employeeName = employee.name;
  } catch (error) {
    console.error("Token verification failed:", error);
    const reason =
      error instanceof Error && error.message.includes("expired")
        ? "expired"
        : "invalid";
    redirect(`/swap/error?reason=${reason}`);
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          Select a Shift to Give Away
        </h1>
        <p className="text-gray-600 mb-6">
          Welcome, <span className="font-semibold">{employeeName}</span>
        </p>

        <SwapClient employeeId={employeeId} token={token} />
      </div>
    </div>
  );
}
