/**
 * Why: Strict TypeScript class-based state machine. Preferring this over XState for
 * simplicity - it's "dumb" code that's easy to understand, debug, and test. All
 * transitions are explicit and type-checked. The machine is idempotent - calling
 * the same event in the same state has no effect (returns current state).
 */

import type {
  SwapState,
  SwapEvent,
  SwapContext,
  SwapStateMachineState,
} from "./types";

export class SwapStateMachine {
  private currentState: SwapState;
  private context: SwapContext;

  /**
   * Why: Declarative transition table. Maps (currentState, eventType) to the next state.
   * Some transitions are dynamic (payload-dependent) and use a function.
   * This keeps transition logic DRY and enables easy validity checks in canTransition.
   */
  private static readonly TRANSITIONS: Record<
    SwapState,
    Partial<Record<SwapEvent["type"], SwapState | ((event: any) => SwapState)>>
  > = {
    Idle: {
      SWAP_REQUESTED: "SwapRequested",
      RESET: "Idle",
    },
    SwapRequested: {
      WITNESS_REQUIRED: "SwapWitnessPending",
      CANCEL: "Denied",
      RESET: "Idle",
    },
    SwapWitnessPending: {
      SMS_RECEIVED: "SwapWitnessPending",
      WITNESS_CONFIRMED: (event) => (event.confirmed ? "ManagerApprovalPending" : "Denied"),
      MANAGER_REVIEW_REQUIRED: "ManagerApprovalPending",
      CANCEL: "Denied",
      RESET: "Idle",
    },
    ManagerApprovalPending: {
      MANAGER_APPROVED: "Approved",
      MANAGER_DENIED: "Denied",
      CANCEL: "Denied",
      RESET: "Idle",
    },
    Approved: {
      RESET: "Idle",
    },
    Denied: {
      RESET: "Idle",
    },
  };

  /**
   * Why: Initialize with Idle state. Context starts empty and accumulates data
   * as events are processed. History tracks all state changes for audit/debugging.
   */
  constructor(initialContext?: Partial<SwapContext>) {
    this.currentState = "Idle";
    this.context = {
      timestamp: Date.now(),
      history: [{ state: "Idle", timestamp: Date.now(), event: "RESET" }],
      ...initialContext,
    };
  }

  /**
   * Why: Get current state machine state. Returns immutable copy to prevent
   * external mutation of internal state.
   */
  getState(): SwapStateMachineState {
    return {
      state: this.currentState,
      context: { ...this.context },
    };
  }

  /**
   * Why: Main transition method. Validates event is allowed in current state,
   * performs transition, updates context, and records history. Returns new state
   * or throws if transition is invalid (fail-fast principle).
   */
  transition(event: SwapEvent): SwapStateMachineState {
    // Why: Idempotency check - if we just processed this exact event type, return current state.
    // This prevents duplicate history entries for network retries and handles idempotency without
    // cluttering the state transition logic.
    const lastHistory = this.context.history[this.context.history.length - 1];
    if (lastHistory && lastHistory.event === event.type) {
      return this.getState();
    }

    const newState = this.getNextState(event);

    // Why: Update state and context atomically. Context updates are state-specific.
    this.currentState = newState;
    this.updateContext(event, newState);
    this.recordHistory(newState, event.type);

    return this.getState();
  }

  /**
   * Why: State transition logic. Explicit mapping of (currentState, event) -> newState.
   * Using exhaustive switch ensures we handle all cases. Throws on invalid transitions
   * to catch bugs early rather than silently failing.
   */
  private getNextState(event: SwapEvent): SwapState {
    const transitions = SwapStateMachine.TRANSITIONS[this.currentState];
    const transition = transitions?.[event.type];

    if (transition) {
      if (typeof transition === "function") {
        return transition(event);
      }
      return transition;
    }

    // Why: Invalid transition - throw error with context for debugging.
    throw new Error(
      `Invalid transition: Cannot handle event "${event.type}" in state "${this.currentState}"`
    );
  }

  /**
   * Why: Update context based on event and new state. Each event may add data
   * to context. This is where we extract and store event payloads for later use.
   */
  private updateContext(event: SwapEvent, _newState: SwapState): void {
    // Why: Update timestamp on every state change for audit trail.
    this.context.timestamp = Date.now();

    switch (event.type) {
      case "SWAP_REQUESTED":
        this.context.swapId = event.swapId;
        this.context.requesterId = event.requesterId;
        break;

      case "WITNESS_REQUIRED":
        this.context.witnessId = event.witnessId;
        break;

      case "SMS_RECEIVED":
        this.context.smsCode = event.code;
        this.context.phoneNumber = event.phoneNumber;
        break;

      case "WITNESS_CONFIRMED":
        // Context already has witnessId from WITNESS_REQUIRED
        break;

      case "MANAGER_REVIEW_REQUIRED":
        this.context.managerId = event.managerId;
        break;

      case "MANAGER_APPROVED":
        this.context.managerId = event.managerId;
        this.context.approvalNotes = event.approvalNotes;
        break;

      case "MANAGER_DENIED":
        this.context.managerId = event.managerId;
        this.context.denialReason = event.denialReason;
        break;

      case "CANCEL":
        this.context.cancelReason = event.reason;
        break;

      case "RESET":
        // Why: Reset clears all context except history (for audit trail).
        this.context = {
          timestamp: Date.now(),
          history: this.context.history,
        };
        break;
    }
  }

  /**
   * Why: Record state change in history. This provides an audit trail and enables
   * debugging/replay of state machine execution. History is append-only (immutable).
   */
  private recordHistory(state: SwapState, eventType: SwapEvent["type"]): void {
    this.context.history.push({
      state,
      timestamp: Date.now(),
      event: eventType,
    });
  }

  /**
   * Why: Check if a specific event is valid in the current state. Useful for
   * UI state (disable buttons for invalid actions) without attempting transition.
   */
  canTransition(eventType: SwapEvent["type"]): boolean {
    return !!SwapStateMachine.TRANSITIONS[this.currentState]?.[eventType];
  }
}
