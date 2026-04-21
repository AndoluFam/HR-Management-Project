/**
 * Why: SwapService orchestrates swap request lifecycle using the state machine.
 * Handles database persistence, state transitions, and audit logging. This is the
 * main business logic layer that coordinates between the state machine, database,
 * and external systems (SMS, notifications, etc.).
 */

import type { PrismaClient } from "@prisma/client";
import { SwapStateMachine } from "./state-machine";
import type { SwapState, SwapContext } from "./types";

export interface CreateRequestInput {
  requesterShiftId: string;
  receiverShiftId: string;
  requesterId: string;
}

export interface WitnessAcceptInput {
  swapRequestId: string;
  witnessId: string;
  confirmed: boolean;
}

export interface ManagerApproveInput {
  swapRequestId: string;
  managerId: string;
  approvalNotes?: string;
}

export interface SwapRequestResult {
  id: string;
  state: SwapState;
  context: SwapContext;
}

export class SwapService {
  constructor(private prisma: PrismaClient) {}

  /**
   * Why: Restore state machine from database state. Creates a new state machine
   * and manually sets its internal state to match the persisted state. This allows
   * us to resume state machine execution from any persisted state.
   */
  restoreStateMachine(
    currentState: string,
    context: SwapContext
  ): SwapStateMachine {
    const stateMachine = new SwapStateMachine(context);
    // Why: Access private field to restore state. This is necessary because
    // the state machine doesn't have a public method to set state.
    (stateMachine as any).currentState = currentState;
    return stateMachine;
  }

  /**
   * Why: Create a new swap request. Initializes state machine in Idle state,
   * transitions to SwapRequested, persists to database, and logs the action.
   * Throws if shifts don't exist or are invalid.
   */
  async createRequest(input: CreateRequestInput): Promise<SwapRequestResult> {
    // Why: Verify shifts exist and are valid for swapping
    const [requesterShift, receiverShift] = await Promise.all([
      this.prisma.shift.findUnique({
        where: { id: input.requesterShiftId },
        include: { employee: true },
      }),
      this.prisma.shift.findUnique({
        where: { id: input.receiverShiftId },
        include: { employee: true },
      }),
    ]);

    if (!requesterShift) {
      throw new Error(`Requester shift not found: ${input.requesterShiftId}`);
    }
    if (!receiverShift) {
      throw new Error(`Receiver shift not found: ${input.receiverShiftId}`);
    }
    if (requesterShift.employeeId !== input.requesterId) {
      throw new Error("Requester does not own the requester shift");
    }

    // Why: Initialize state machine and transition to SwapRequested
    const stateMachine = new SwapStateMachine();
    const swapId = `swap-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const newState = stateMachine.transition({
      type: "SWAP_REQUESTED",
      swapId,
      requesterId: input.requesterId,
    });

    // Why: Persist to database in a transaction to ensure consistency
    const swapRequest = await this.prisma.$transaction(async (tx) => {
      const created = await tx.swapRequest.create({
        data: {
          requesterShiftId: input.requesterShiftId,
          receiverShiftId: input.receiverShiftId,
          requesterId: input.requesterId,
          receiverId: null, // Set when witness accepts
          state: newState.state,
          context: newState.context as object,
        },
      });

      // Why: Create audit log entry for state transition
      await tx.auditLog.create({
        data: {
          entityType: "SwapRequest",
          entityId: created.id,
          action: "state_transition",
          oldState: "Idle",
          newState: newState.state,
          userId: input.requesterId,
          metadata: {
            event: "SWAP_REQUESTED",
            swapId,
            requesterShiftId: input.requesterShiftId,
            receiverShiftId: input.receiverShiftId,
          },
        },
      });

      return created;
    });

    return {
      id: swapRequest.id,
      state: swapRequest.state as SwapState,
      context: swapRequest.context as unknown as SwapContext,
    };
  }

  /**
   * Why: Witness accepts the swap request. Loads current state from database,
   * transitions state machine, updates database, and logs the action.
   * Throws if swap request not found or invalid state transition.
   */
  async witnessAccept(input: WitnessAcceptInput): Promise<SwapRequestResult> {
    // Why: Load swap request and current state
    const swapRequest = await this.prisma.swapRequest.findUnique({
      where: { id: input.swapRequestId },
    });

    if (!swapRequest) {
      throw new Error(`Swap request not found: ${input.swapRequestId}`);
    }

    // Why: Initialize state machine with current state and context
    // Need to restore state machine to current database state
    const stateMachine = this.restoreStateMachine(
      swapRequest.state,
      swapRequest.context as unknown as SwapContext
    );

    // Why: Transition based on witness confirmation
    let newState;
    if (input.confirmed) {
      // If in SwapRequested, transition to SwapWitnessPending first,
      // then immediately to ManagerApprovalPending to complete the acceptance
      if (swapRequest.state === "SwapRequested") {
        stateMachine.transition({
          type: "WITNESS_REQUIRED",
          witnessId: input.witnessId,
        });
        newState = stateMachine.transition({
          type: "WITNESS_CONFIRMED",
          witnessId: input.witnessId,
          confirmed: true,
        });
      } else {
        // Already in SwapWitnessPending, confirm to move to ManagerApprovalPending
        newState = stateMachine.transition({
          type: "WITNESS_CONFIRMED",
          witnessId: input.witnessId,
          confirmed: true,
        });
      }
    } else {
      // Witness denied - move to Denied
      newState = stateMachine.transition({
        type: "WITNESS_CONFIRMED",
        witnessId: input.witnessId,
        confirmed: false,
      });
    }

    // Why: Persist state change in transaction
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.swapRequest.update({
        where: { id: input.swapRequestId },
        data: {
          state: newState.state,
          context: newState.context as object,
          receiverId: input.confirmed ? input.witnessId : swapRequest.receiverId,
        },
      });

      // Why: Create audit log entry
      await tx.auditLog.create({
        data: {
          entityType: "SwapRequest",
          entityId: input.swapRequestId,
          action: "state_transition",
          oldState: swapRequest.state,
          newState: newState.state,
          userId: input.witnessId,
          metadata: {
            event: "WITNESS_CONFIRMED",
            confirmed: input.confirmed,
          },
        },
      });

      return result;
    });

    return {
      id: updated.id,
      state: updated.state as SwapState,
      context: updated.context as unknown as SwapContext,
    };
  }

  /**
   * Why: Manager approves the swap request. Loads current state, transitions
   * to Approved, updates database, and logs the action. Throws if invalid
   * state transition (e.g., trying to approve before witness accepts).
   */
  async managerApprove(input: ManagerApproveInput): Promise<SwapRequestResult> {
    // Why: Load swap request and current state
    const swapRequest = await this.prisma.swapRequest.findUnique({
      where: { id: input.swapRequestId },
    });

    if (!swapRequest) {
      throw new Error(`Swap request not found: ${input.swapRequestId}`);
    }

    // Why: Verify we're in a state that allows manager approval
    if (swapRequest.state !== "ManagerApprovalPending") {
      throw new Error(
        `Cannot approve swap request in state "${swapRequest.state}". Must be in "ManagerApprovalPending" state.`
      );
    }

    // Why: Initialize state machine with current state
    const stateMachine = this.restoreStateMachine(
      swapRequest.state,
      swapRequest.context as unknown as SwapContext
    );

    // Why: Transition to Approved
    const newState = stateMachine.transition({
      type: "MANAGER_APPROVED",
      managerId: input.managerId,
      approvalNotes: input.approvalNotes,
    });

    // Why: Persist state change in transaction
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.swapRequest.update({
        where: { id: input.swapRequestId },
        data: {
          state: newState.state,
          context: newState.context as object,
        },
      });

      // Why: Create audit log entry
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
            approvalNotes: input.approvalNotes,
          },
        },
      });

      return result;
    });

    return {
      id: updated.id,
      state: updated.state as SwapState,
      context: updated.context as unknown as SwapContext,
    };
  }

  /**
   * Why: Process SMS reply from employee. Looks up employee by phone number,
   * finds their pending swap requests, and processes the confirmation.
   * This is a convenience wrapper for SMS-based workflows where we only
   * have the phone number, not the swap request ID.
   */
  async processReply(
    phoneNumber: string,
    reply: "YES" | "CONFIRM"
  ): Promise<SwapRequestResult | null> {
    // Why: Normalize phone number to match database format (digits only)
    const normalizedPhone = phoneNumber.replace(/\D/g, "");

    // Why: Find employee by phone number
    const employee = await this.prisma.employee.findUnique({
      where: { phone: normalizedPhone },
    });

    if (!employee) {
      throw new Error(`Employee not found for phone: ${phoneNumber}`);
    }

    // Why: Find the most recent pending swap request for this employee
    // where their shift is the target (receiverShift)
    const swapRequest = await this.prisma.swapRequest.findFirst({
      where: {
        receiverShift: {
          employeeId: employee.id,
        },
        state: {
          in: ["SwapRequested", "SwapWitnessPending"],
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!swapRequest) {
      throw new Error(
        `No pending swap request found for employee: ${employee.id}`
      );
    }

    // Why: Process the witness acceptance
    return this.witnessAccept({
      swapRequestId: swapRequest.id,
      witnessId: employee.id,
      confirmed: reply === "YES" || reply === "CONFIRM",
    });
  }
}

