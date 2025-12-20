/**
 * Why: Twilio webhook endpoint for handling inbound SMS messages. Validates
 * Twilio signature to ensure requests are authentic, processes SMS commands,
 * and sends replies. Uses raw body for signature validation (required by Twilio).
 */

import { NextRequest, NextResponse } from "next/server";
import { validateRequest } from "twilio";
import { prisma } from "@/lib/prisma";
import { SwapService } from "@/lib/swap/swap-service";
import { generateSwapLink } from "@/utils/tokens";

// Why: Disable body parsing to get raw body for signature validation.
// Twilio requires the raw body to validate the X-Twilio-Signature header.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Why: Validate Twilio webhook signature. Twilio signs all webhook requests
 * with a signature in the X-Twilio-Signature header. We must validate this
 * to ensure the request is authentic and hasn't been tampered with.
 */
async function validateTwilioSignature(
  request: NextRequest,
  body: string
): Promise<boolean> {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    console.error("TWILIO_AUTH_TOKEN not configured");
    return false;
  }

  try {
    // Why: Get the signature header for validation
    const signature = request.headers.get("X-Twilio-Signature");

    if (!signature) {
      return false;
    }

    // Why: Construct the full URL for signature validation
    const url = new URL(request.url);
    const fullUrl = `${url.protocol}//${url.host}${url.pathname}${url.search}`;

    // Why: Twilio's validateRequest function checks the signature against
    // the URL and body. Returns true if valid, false otherwise.
    // Note: validateRequest expects body as Record<string, any> or string
    // We pass it as string since we have the raw body
    return validateRequest(authToken, signature, fullUrl, body as any);
  } catch (error) {
    console.error("Error validating Twilio signature:", error);
    return false;
  }
}

/**
 * Why: POST handler for Twilio webhook. Processes inbound SMS messages,
 * validates signature, handles commands (SWAP, YES, CONFIRM), and sends replies.
 */
export async function POST(request: NextRequest) {
  try {
    // Why: Read raw body as string for signature validation. Twilio requires
    // the exact body bytes that were sent to validate the signature.
    const rawBody = await request.text();

    // Why: Development bypass for local testing with curl. In production, we must
    // validate the Twilio signature to prevent unauthorized access.
    if (process.env.NODE_ENV === "development") {
      console.log("⚠️ DEV MODE: Skipping Twilio Signature Validation");
      // Proceed with logic immediately, skipping validateRequest()
    } else {
      // Why: Validate Twilio signature first - fail fast if request is not authentic
      // Note: We need to validate before parsing, but validateRequest needs the URL
      // which we can construct from the request
      const isValid = await validateTwilioSignature(request, rawBody);
      if (!isValid) {
        console.warn("Invalid Twilio signature - rejecting request");
        return NextResponse.json(
          { error: "Invalid signature" },
          { status: 403 }
        );
      }
    }

    // Why: Parse form data from Twilio webhook. Twilio sends data as
    // application/x-www-form-urlencoded, not JSON. We need to recreate
    // the request with the body to parse form data.
    const formData = await new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    }).formData();

    const body = formData.get("Body")?.toString().toUpperCase().trim() || "";
    const fromPhone = formData.get("From")?.toString() || "";

    console.log(`Received SMS from ${fromPhone}: ${body}`);

    const swapService = new SwapService(prisma);

    // Why: Handle SWAP command - generate magic link for employee
    if (body.includes("SWAP")) {
      // Why: Normalize phone number to lookup employee
      const normalizedPhone = fromPhone.replace(/\D/g, "");

      const employee = await prisma.employee.findUnique({
        where: { phone: normalizedPhone },
      });

      if (!employee) {
        return new NextResponse(
          `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Sorry, your phone number is not registered. Please contact your administrator.</Message>
</Response>`,
          {
            status: 200,
            headers: { "Content-Type": "text/xml" },
          }
        );
      }

      // Why: Generate magic link token
      const token = generateSwapLink(employee.id);
      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3002";
      const magicLink = `${baseUrl}/swap?token=${token}`;

      return new NextResponse(
        `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Tap to pick a shift: ${magicLink}</Message>
</Response>`,
        {
          status: 200,
          headers: { "Content-Type": "text/xml" },
        }
      );
    }

    // Why: Handle YES command - accept swap request and move to ManagerApprovalPending
    if (body === "YES" || body === "CONFIRM") {
      // Why: Use the exact phone number string from formData.get("From"), then normalize
      // for database lookup (database stores normalized phone numbers - digits only)
      const normalizedPhone = fromPhone.replace(/\D/g, "");

      const employee = await prisma.employee.findUnique({
        where: { phone: normalizedPhone },
      });

      if (!employee) {
        return new NextResponse(
          `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Sorry, your phone number is not registered. Please contact your administrator.</Message>
</Response>`,
          {
            status: 200,
            headers: { "Content-Type": "text/xml" },
          }
        );
      }

      // Why: Find the most recent SwapRequest in SwapRequested or SwapWitnessPending state
      // Both states can be transitioned to ManagerApprovalPending when user replies 'YES'
      const swapRequest = await prisma.swapRequest.findFirst({
        where: {
          state: {
            in: ["SwapRequested", "SwapWitnessPending"],
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      if (!swapRequest) {
        return new NextResponse(
          `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>No pending swaps found.</Message>
</Response>`,
          {
            status: 200,
            headers: { "Content-Type": "text/xml" },
          }
        );
      }

      // Why: Use SwapService to handle state transitions properly
      // For both SwapRequested and SwapWitnessPending, transition to ManagerApprovalPending
      try {
        // Why: Restore state machine from current database state
        const stateMachine = swapService.restoreStateMachine(
          swapRequest.state,
          swapRequest.context as any
        );

        let newState;
        if (swapRequest.state === "SwapRequested") {
          // Why: If in SwapRequested, first transition to SwapWitnessPending
          stateMachine.transition({
            type: "WITNESS_REQUIRED",
            witnessId: employee.id,
          });
          // Then transition to ManagerApprovalPending
          newState = stateMachine.transition({
            type: "WITNESS_CONFIRMED",
            witnessId: employee.id,
            confirmed: true,
          });
        } else if (swapRequest.state === "SwapWitnessPending") {
          // Why: If already in SwapWitnessPending, transition directly to ManagerApprovalPending
          newState = stateMachine.transition({
            type: "WITNESS_CONFIRMED",
            witnessId: employee.id,
            confirmed: true,
          });
        } else {
          throw new Error(`Unexpected state: ${swapRequest.state}`);
        }

        // Why: Persist state change in transaction
        await prisma.$transaction(async (tx) => {
          await tx.swapRequest.update({
            where: { id: swapRequest.id },
            data: {
              state: newState.state,
              context: newState.context as object,
              receiverId: employee.id,
            },
          });

          // Why: Create audit log entry
          await tx.auditLog.create({
            data: {
              entityType: "SwapRequest",
              entityId: swapRequest.id,
              action: "state_transition",
              oldState: swapRequest.state,
              newState: newState.state,
              userId: employee.id,
              metadata: {
                event: "WITNESS_CONFIRMED",
                confirmed: true,
                acceptedBy: employee.name,
                acceptedByPhone: normalizedPhone,
              },
            },
          });
        });
      } catch (error) {
        console.error("Error processing swap acceptance:", error);
        return new NextResponse(
          `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Error processing swap request. Please try again later.</Message>
</Response>`,
          {
            status: 200,
            headers: { "Content-Type": "text/xml" },
          }
        );
      }

      return new NextResponse(
        `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Thanks! The manager has been notified.</Message>
</Response>`,
        {
          status: 200,
          headers: { "Content-Type": "text/xml" },
        }
      );
    }

    // Why: Default reply for unknown commands
    return new NextResponse(
      `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Unknown command. Text SWAP to trade shifts, or YES to confirm a swap request.</Message>
</Response>`,
      {
        status: 200,
        headers: { "Content-Type": "text/xml" },
      }
    );
  } catch (error) {
    console.error("Error processing Twilio webhook:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
