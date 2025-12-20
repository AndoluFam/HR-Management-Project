/**
 * Why: Shift router for tRPC. Provides procedures for querying and managing shifts.
 * This replaces the example router and works with the actual domain model (Shift).
 * Each procedure is idempotent where possible and uses Zod for input validation.
 */

import { z } from "zod";
import { router, publicProcedure } from "../init";

export const shiftRouter = router({
  // Why: Get all shifts. Simple query with no side effects - fully idempotent.
  // Returns shifts ordered by start time for predictable ordering.
  getAll: publicProcedure.query(async ({ ctx }) => {
    return ctx.prisma.shift.findMany({
      orderBy: { startTime: "asc" },
    });
  }),

  // Why: Get shifts for a specific employee. Used by the swap page to show
  // the current user's available shifts. Only returns future shifts that are
  // scheduled (not swapped or cancelled).
  getMyShifts: publicProcedure
    .input(z.object({ employeeId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.prisma.shift.findMany({
        where: {
          employeeId: input.employeeId,
          startTime: {
            gte: new Date(), // Only future shifts
          },
          status: "scheduled", // Only scheduled shifts (not swapped/cancelled)
        },
        orderBy: { startTime: "asc" },
        include: {
          employee: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      });
    }),

  // Why: Get available shifts from other employees that can be swapped with.
  // Used when creating a swap request to show which shifts the user can swap for.
  getAvailableShifts: publicProcedure
    .input(z.object({ employeeId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.prisma.shift.findMany({
        where: {
          employeeId: {
            not: input.employeeId, // Exclude current employee's shifts
          },
          startTime: {
            gte: new Date(), // Only future shifts
          },
          status: "scheduled", // Only scheduled shifts (not swapped/cancelled)
        },
        orderBy: { startTime: "asc" },
        include: {
          employee: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      });
    }),

  // Why: Get all pending swap requests that need manager approval.
  // Used by the manager dashboard to show swaps waiting for approval.
  getPendingSwapRequests: publicProcedure.query(async ({ ctx }) => {
    return ctx.prisma.swapRequest.findMany({
      where: {
        state: "ManagerApprovalPending",
      },
      include: {
        requesterShift: {
          include: {
            employee: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
        receiverShift: {
          include: {
            employee: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
        requester: {
          select: {
            name: true,
            email: true,
          },
        },
        receiver: {
          select: {
            name: true,
            email: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }),

  // Why: Create a swap request. Takes the requester's shift ID and either the receiver's
  // shift ID or receiver's employee ID. If receiverId is provided, finds a shift for
  // that employee to use as receiverShiftId. Uses SwapService to create the request
  // through the state machine, ensuring proper state transitions and audit logging.
  createSwapRequest: publicProcedure
    .input(
      z.object({
        requesterShiftId: z.string(),
        requesterId: z.string(),
        receiverShiftId: z.string().optional(),
        receiverId: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // Why: Import SwapService dynamically to avoid circular dependencies
      const { SwapService } = await import("@/lib/swap/swap-service");
      const swapService = new SwapService(ctx.prisma);

      let receiverShiftId = input.receiverShiftId;

      // Why: If receiverId is provided instead of receiverShiftId, find a shift for that employee
      if (!receiverShiftId && input.receiverId) {
        const receiverShift = await ctx.prisma.shift.findFirst({
          where: {
            employeeId: input.receiverId,
            startTime: {
              gte: new Date(), // Only future shifts
            },
            status: "scheduled", // Only scheduled shifts
          },
          orderBy: {
            startTime: "asc", // Get the earliest available shift
          },
        });

        if (!receiverShift) {
          throw new Error(
            `No available shifts found for employee: ${input.receiverId}`
          );
        }

        receiverShiftId = receiverShift.id;
      }

      if (!receiverShiftId) {
        throw new Error(
          "Either receiverShiftId or receiverId must be provided"
        );
      }

      return swapService.createRequest({
        requesterShiftId: input.requesterShiftId,
        receiverShiftId,
        requesterId: input.requesterId,
      });
    }),

  // Why: Manager approves a swap request. Verifies the request is in ManagerApprovalPending
  // state, swaps the employees on both shifts, updates the swap request state to Approved,
  // and creates an audit log entry. All operations are performed in a transaction for
  // atomicity - if any step fails, the entire operation is rolled back.
  approveSwapRequest: publicProcedure
    .input(
      z.object({
        swapRequestId: z.string(),
        managerId: z.string(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // Why: Import SwapService dynamically to avoid circular dependencies
      const { SwapService } = await import("@/lib/swap/swap-service");
      const swapService = new SwapService(ctx.prisma);

      // Why: Perform all operations in a transaction to ensure atomicity
      await ctx.prisma.$transaction(async (tx) => {
        // Why: Fetch the swap request and verify it exists and is in the correct state
        const swapRequest = await tx.swapRequest.findUnique({
          where: { id: input.swapRequestId },
          include: {
            requesterShift: true,
            receiverShift: true,
          },
        });

        if (!swapRequest) {
          throw new Error(`Swap request not found: ${input.swapRequestId}`);
        }

        if (swapRequest.state !== "ManagerApprovalPending") {
          throw new Error(
            `Cannot approve swap request in state "${swapRequest.state}". Must be in "ManagerApprovalPending" state.`
          );
        }

        // Why: Verify shifts exist
        if (!swapRequest.requesterShift) {
          throw new Error(
            `Requester shift not found: ${swapRequest.requesterShiftId}`
          );
        }
        if (!swapRequest.receiverShift) {
          throw new Error(
            `Receiver shift not found: ${swapRequest.receiverShiftId}`
          );
        }

        // Why: Verify receiver is set (should be set when witness accepts)
        if (!swapRequest.receiverId) {
          throw new Error(
            `Receiver ID not set for swap request: ${input.swapRequestId}`
          );
        }

        // Why: Use state machine to transition to Approved state
        const stateMachine = swapService.restoreStateMachine(
          swapRequest.state,
          swapRequest.context as any
        );

        const newState = stateMachine.transition({
          type: "MANAGER_APPROVED",
          managerId: input.managerId,
        });

        // Why: Swap the employees on the shifts
        // Shift A (requesterShiftId): Set employeeId to Receiver (Bob)
        await tx.shift.update({
          where: { id: swapRequest.requesterShiftId },
          data: {
            employeeId: swapRequest.receiverId,
            status: "swapped",
          },
        });

        // Shift B (receiverShiftId): Set employeeId to Requester (Alice)
        await tx.shift.update({
          where: { id: swapRequest.receiverShiftId },
          data: {
            employeeId: swapRequest.requesterId,
            status: "swapped",
          },
        });

        // Why: Update SwapRequest state to 'Approved'
        await tx.swapRequest.update({
          where: { id: input.swapRequestId },
          data: {
            state: newState.state,
            context: newState.context as object,
          },
        });

        // Why: Create AuditLog entry for the approval
        await tx.auditLog.create({
          data: {
            entityType: "SwapRequest",
            entityId: input.swapRequestId,
            action: "state_transition",
            oldState: swapRequest.state,
            newState: newState.state,
            userId: input.managerId,
            metadata: {
              event: "MANAGER_APPROVED",
              requesterShiftId: swapRequest.requesterShiftId,
              receiverShiftId: swapRequest.receiverShiftId,
              requesterId: swapRequest.requesterId,
              receiverId: swapRequest.receiverId,
            },
          },
        });
      });

      return { success: true };
    }),
});

