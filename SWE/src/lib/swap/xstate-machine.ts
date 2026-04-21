/**
 * Why: XState version of the swap state machine. Alternative to the class-based
 * implementation. XState provides visualization, better tooling, and guarantees
 * about state machine correctness. Use this if you need advanced features like
 * guards, actions, or want to leverage XState's ecosystem.
 */

import { createMachine, assign, type ActorRefFrom } from "xstate";
import type { SwapContext, SwapState } from "./types";

/**
 * Why: XState machine definition. The machine is a pure configuration object
 * that describes all states, transitions, and context updates declaratively.
 * XState handles execution, validation, and provides type safety.
 */
export const swapMachine = createMachine(
  {
    id: "swapStateMachine",
    initial: "Idle",
    types: {} as {
      context: SwapContext;
      events:
        | { type: "SWAP_REQUESTED"; swapId: string; requesterId: string }
        | { type: "WITNESS_REQUIRED"; witnessId: string }
        | { type: "SMS_RECEIVED"; code: string; phoneNumber: string }
        | { type: "WITNESS_CONFIRMED"; witnessId: string; confirmed: boolean }
        | { type: "MANAGER_REVIEW_REQUIRED"; managerId: string }
        | { type: "MANAGER_APPROVED"; managerId: string; approvalNotes?: string }
        | { type: "MANAGER_DENIED"; managerId: string; denialReason: string }
        | { type: "CANCEL"; reason: string }
        | { type: "RESET" };
    },
    context: {
      timestamp: Date.now(),
      history: [],
    } as SwapContext,
    states: {
      Idle: {
        on: {
          SWAP_REQUESTED: {
            target: "SwapRequested",
            actions: assign({
              swapId: ({ event }) => event.swapId,
              requesterId: ({ event }) => event.requesterId,
              timestamp: () => Date.now(),
            }),
          },
          RESET: {
            target: "Idle",
            actions: assign({
              timestamp: () => Date.now(),
            }),
          },
        },
      },
      SwapRequested: {
        on: {
          WITNESS_REQUIRED: {
            target: "SwapWitnessPending",
            actions: assign({
              witnessId: ({ event }) => event.witnessId,
              timestamp: () => Date.now(),
            }),
          },
          CANCEL: {
            target: "Denied",
            actions: assign({
              cancelReason: ({ event }) => event.reason,
              timestamp: () => Date.now(),
            }),
          },
          RESET: {
            target: "Idle",
            actions: assign({
              timestamp: () => Date.now(),
            }),
          },
        },
      },
      SwapWitnessPending: {
        on: {
          SMS_RECEIVED: {
            target: "SwapWitnessPending", // Self-transition to update context
            actions: assign({
              smsCode: ({ event }) => event.code,
              phoneNumber: ({ event }) => event.phoneNumber,
              timestamp: () => Date.now(),
            }),
          },
          WITNESS_CONFIRMED: [
            {
              guard: ({ event }) => event.confirmed === true,
              target: "ManagerApprovalPending",
              actions: assign({
                timestamp: () => Date.now(),
              }),
            },
            {
              guard: ({ event }) => event.confirmed === false,
              target: "Denied",
              actions: assign({
                timestamp: () => Date.now(),
              }),
            },
          ],
          MANAGER_REVIEW_REQUIRED: {
            target: "ManagerApprovalPending",
            actions: assign({
              managerId: ({ event }) => event.managerId,
              timestamp: () => Date.now(),
            }),
          },
          CANCEL: {
            target: "Denied",
            actions: assign({
              cancelReason: ({ event }) => event.reason,
              timestamp: () => Date.now(),
            }),
          },
          RESET: {
            target: "Idle",
            actions: assign({
              timestamp: () => Date.now(),
            }),
          },
        },
      },
      ManagerApprovalPending: {
        on: {
          MANAGER_APPROVED: {
            target: "Approved",
            actions: assign({
              managerId: ({ event }) => event.managerId,
              approvalNotes: ({ event }) => event.approvalNotes,
              timestamp: () => Date.now(),
            }),
          },
          MANAGER_DENIED: {
            target: "Denied",
            actions: assign({
              managerId: ({ event }) => event.managerId,
              denialReason: ({ event }) => event.denialReason,
              timestamp: () => Date.now(),
            }),
          },
          CANCEL: {
            target: "Denied",
            actions: assign({
              cancelReason: ({ event }) => event.reason,
              timestamp: () => Date.now(),
            }),
          },
          RESET: {
            target: "Idle",
            actions: assign({
              timestamp: () => Date.now(),
            }),
          },
        },
      },
      Approved: {
        type: "final",
        on: {
          RESET: {
            target: "Idle",
            actions: assign({
              timestamp: () => Date.now(),
            }),
          },
        },
      },
      Denied: {
        type: "final",
        on: {
          RESET: {
            target: "Idle",
            actions: assign({
              timestamp: () => Date.now(),
            }),
          },
        },
      },
    },
  },
  {
    actions: {
      // Why: Record history on every state transition. XState doesn't have
      // built-in history tracking, so we use actions to append to context.
      recordHistory: assign({
        history: ({ context, event }) => [
          ...(context.history || []),
          {
            state: "Idle" as SwapState, // Temporary placeholder as XState handles state inherently
            timestamp: Date.now(),
            event: event.type,
          },
        ],
      }),
    },
  }
);

export type SwapActor = ActorRefFrom<typeof swapMachine>;

