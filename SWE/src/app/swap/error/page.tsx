/**
 * Why: Error page for swap magic link failures. Displays user-friendly
 * error messages for common failure scenarios (expired token, invalid token, etc.).
 */

interface SwapErrorPageProps {
  searchParams: Promise<{ reason?: string }>;
}

const errorMessages: Record<string, string> = {
  missing_token: "No token provided. Please use the link from your SMS message.",
  invalid: "Invalid link. Please request a new link by texting SWAP.",
  expired: "This link has expired. Please request a new link by texting SWAP.",
  employee_not_found: "Your account could not be found. Please contact your administrator.",
};

export default async function SwapErrorPage({
  searchParams,
}: SwapErrorPageProps) {
  const params = await searchParams;
  const reason = params.reason || "unknown";
  const message = errorMessages[reason] || "An error occurred. Please try again.";

  return (
    <div style={{ padding: "2rem", maxWidth: "600px", margin: "0 auto", textAlign: "center" }}>
      <h1 style={{ color: "#d32f2f", marginBottom: "1rem" }}>Error</h1>
      <p style={{ fontSize: "1.125rem", marginBottom: "2rem", color: "#666" }}>
        {message}
      </p>
      <div
        style={{
          padding: "1.5rem",
          background: "#fff3cd",
          border: "1px solid #ffc107",
          borderRadius: "8px",
          marginTop: "2rem",
        }}
      >
        <p style={{ margin: 0, color: "#856404" }}>
          <strong>Need help?</strong> Text SWAP to your shift coordinator to
          receive a new link.
        </p>
      </div>
    </div>
  );
}

