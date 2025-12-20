/**
 * Why: Client component for the Manager Dashboard. Fetches pending swap requests
 * and provides UI for managers to approve them. Uses tRPC for data fetching and
 * mutations with React Query for optimistic updates.
 */

"use client";

import { trpc } from "@/lib/trpc/react";

export default function ManagerDashboard() {
  const { data: pendingSwaps, isLoading, error, refetch } =
    trpc.shift.getPendingSwapRequests.useQuery(undefined, {
      refetchOnMount: true,
    });

  const approveMutation = trpc.shift.approveSwapRequest.useMutation({
    onSuccess: () => {
      alert("Approved!");
      refetch();
    },
    onError: (error) => {
      alert(`Error: ${error.message}`);
    },
  });

  const handleApprove = (swapRequestId: string) => {
    if (confirm("Are you sure you want to approve this swap request?")) {
      approveMutation.mutate({
        swapRequestId,
        managerId: "manager-123", // Hardcoded manager ID for now
      });
    }
  };

  if (isLoading) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-600">Loading pending swap requests...</p>
        <div className="mt-4 flex justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
        <p className="text-red-800 font-medium">Error loading swap requests</p>
        <p className="text-red-600 text-sm mt-2">{error.message}</p>
        <button
          onClick={() => refetch()}
          className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!pendingSwaps || pendingSwaps.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow-sm p-6 text-center">
        <p className="text-gray-600">
          No pending swap requests. All caught up! 🎉
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {pendingSwaps.map((swap) => {
        const requesterName =
          swap.requester?.name ||
          swap.requesterShift?.employee?.name ||
          "Unknown";
        const receiverName =
          swap.receiver?.name ||
          swap.receiverShift?.employee?.name ||
          "Unknown";
        const shiftDate = swap.requesterShift?.startTime
          ? new Date(swap.requesterShift.startTime).toLocaleDateString("en-US", {
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            })
          : "Unknown date";

        return (
          <div
            key={swap.id}
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex-1">
                <p className="text-lg font-semibold text-gray-900">
                  {requesterName} wants to give {shiftDate} to {receiverName}
                </p>
                <div className="mt-2 text-sm text-gray-600">
                  <p>
                    <span className="font-medium">Requester Shift:</span>{" "}
                    {swap.requesterShift?.startTime
                      ? new Date(
                          swap.requesterShift.startTime
                        ).toLocaleString("en-US")
                      : "N/A"}
                    {" - "}
                    {swap.requesterShift?.endTime
                      ? new Date(
                          swap.requesterShift.endTime
                        ).toLocaleTimeString("en-US", {
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "N/A"}
                  </p>
                  <p className="mt-1">
                    <span className="font-medium">Receiver Shift:</span>{" "}
                    {swap.receiverShift?.startTime
                      ? new Date(
                          swap.receiverShift.startTime
                        ).toLocaleString("en-US")
                      : "N/A"}
                    {" - "}
                    {swap.receiverShift?.endTime
                      ? new Date(
                          swap.receiverShift.endTime
                        ).toLocaleTimeString("en-US", {
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "N/A"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => handleApprove(swap.id)}
                disabled={approveMutation.isLoading}
                className="px-6 py-2 bg-green-600 text-white font-medium rounded-lg hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {approveMutation.isLoading ? "Approving..." : "Approve"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

