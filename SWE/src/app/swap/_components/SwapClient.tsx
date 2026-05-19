/**
 * Why: Client component for swap selection UI. Handles fetching user's shifts,
 * displaying them in a mobile-friendly card layout, and creating swap requests
 * via tRPC mutation. Uses React Query for data fetching and optimistic updates.
 */

"use client";

import { trpc } from "@/lib/trpc/react";
import { useState } from "react";

interface SwapClientProps {
  employeeId: string;
  token: string;
}

export default function SwapClient({ employeeId, token: _token }: SwapClientProps) {
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const [selectedReceiverId, setSelectedReceiverId] = useState<string>("");
  const [showModal, setShowModal] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Why: Fetch user's future shifts. Only shows scheduled shifts that haven't started.
  const { data: shifts, isLoading, error, refetch } = trpc.shift.getMyShifts.useQuery(
    { employeeId },
    {
      refetchOnMount: false,
      onError: (err) => {
        console.error("tRPC Error loading shifts:", err);
      },
      onSuccess: (data) => {
        console.log("Shifts loaded successfully:", data?.length || 0);
      },
    }
  );

  // Why: Fetch all employees to show in the co-worker selection dropdown.
  // Using a 5-minute staleTime as the employee list is relatively static.
  const { data: employees, isLoading: employeesLoading } =
    trpc.employee.getAll.useQuery(undefined, {
      refetchOnMount: false,
      staleTime: 5 * 60 * 1000, // 5 minutes
    });

  // Why: Filter out the current user from the employee list
  const availableEmployees =
    employees?.filter((emp) => emp.id !== employeeId) || [];

  // Why: Mutation for creating swap requests. On success, shows confirmation and
  // refetches shifts to update the UI. On error, displays error message.
  const createSwapMutation = trpc.shift.createSwapRequest.useMutation({
    onSuccess: () => {
      setMessage({
        type: "success",
        text: "Swap request created successfully! You'll be notified when someone accepts.",
      });
      setSelectedShiftId(null);
      setSelectedReceiverId("");
      setShowModal(false);
      refetch();
    },
    onError: (error) => {
      setMessage({
        type: "error",
        text: error.message || "Failed to create swap request. Please try again.",
      });
    },
  });

  const handleSelectShift = (shiftId: string) => {
    setSelectedShiftId(shiftId);
    setSelectedReceiverId("");
    setMessage(null);
    setShowModal(true);
  };

  const handleConfirmRequest = () => {
    if (!selectedShiftId || !selectedReceiverId) {
      setMessage({
        type: "error",
        text: "Please select a co-worker to swap with.",
      });
      return;
    }

    // Why: Call the mutation with requesterShiftId, receiverId, and requesterId
    createSwapMutation.mutate({
      requesterShiftId: selectedShiftId,
      receiverId: selectedReceiverId,
      requesterId: employeeId, // <--- Crucial: Use employeeId from props
    });
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setSelectedShiftId(null);
    setSelectedReceiverId("");
  };

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
        <p className="text-red-800 font-medium">Error loading shifts</p>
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

  if (isLoading) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-600">Loading your shifts...</p>
        <div className="mt-4 flex justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  if (!shifts || shifts.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow-sm p-6 text-center">
        <p className="text-gray-600">
          You don&apos;t have any upcoming shifts available for swapping.
        </p>
      </div>
    );
  }

  return (
    <div>
      {message && (
        <div
          className={`mb-4 p-4 rounded-lg ${
            message.type === "success"
              ? "bg-green-50 text-green-800 border border-green-200"
              : "bg-red-50 text-red-800 border border-red-200"
          }`}
        >
          <p className="font-medium">{message.text}</p>
        </div>
      )}

      <div className="space-y-4">
        {shifts.map((shift) => (
          <div
            key={shift.id}
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <h3 className="text-lg font-semibold text-gray-900">
                    {new Date(shift.startTime).toLocaleDateString("en-US", {
                      weekday: "long",
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </h3>
                  <span className="px-2 py-1 text-xs font-medium bg-blue-100 text-blue-800 rounded-full capitalize">
                    {shift.shiftType}
                  </span>
                </div>
                <div className="text-gray-600">
                  <p className="text-sm">
                    <span className="font-medium">Time:</span>{" "}
                    {new Date(shift.startTime).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}{" "}
                    -{" "}
                    {new Date(shift.endTime).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </div>
              <button
                onClick={() => handleSelectShift(shift.id)}
                disabled={createSwapMutation.isLoading || selectedShiftId === shift.id}
                className="px-6 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {createSwapMutation.isLoading && selectedShiftId === shift.id
                  ? "Creating..."
                  : "Select"}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 p-4 bg-gray-100 rounded-lg text-sm text-gray-600">
        <p>
          <strong>Note:</strong> This link will expire in 1 hour for security.
          If you need a new link, text SWAP to your shift coordinator.
        </p>
      </div>

      {/* Modal for selecting co-worker */}
      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">
              Select a Co-worker to Swap With
            </h2>

            {employeesLoading ? (
              <div className="text-center py-4">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600 mx-auto"></div>
                <p className="text-gray-600 mt-2">Loading employees...</p>
              </div>
            ) : availableEmployees.length === 0 ? (
              <div className="text-center py-4">
                <p className="text-gray-600">
                  No other employees available to swap with.
                </p>
              </div>
            ) : (
              <>
                <div className="mb-4">
                  <label
                    htmlFor="employee-select"
                    className="block text-sm font-medium text-gray-700 mb-2"
                  >
                    Choose a co-worker:
                  </label>
                  <select
                    id="employee-select"
                    value={selectedReceiverId}
                    onChange={(e) => setSelectedReceiverId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">-- Select an employee --</option>
                    {availableEmployees.map((employee) => (
                      <option key={employee.id} value={employee.id}>
                        {employee.name} ({employee.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex gap-3 justify-end">
                  <button
                    onClick={handleCloseModal}
                    disabled={createSwapMutation.isLoading}
                    className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirmRequest}
                    disabled={
                      createSwapMutation.isLoading || !selectedReceiverId
                    }
                    className="px-6 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
                  >
                    {createSwapMutation.isLoading
                      ? "Creating..."
                      : "Confirm Request"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

