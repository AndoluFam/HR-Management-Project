/**
 * Why: Manager Dashboard page for approving pending swap requests.
 * This is a server component that renders the client component which
 * handles data fetching and interactions.
 */

import ManagerDashboard from "./_components/ManagerDashboard";

export default function ManagerPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Manager Dashboard</h1>
        <ManagerDashboard />
      </div>
    </div>
  );
}

