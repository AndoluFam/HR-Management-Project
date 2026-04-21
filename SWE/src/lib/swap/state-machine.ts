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
    switch (this.currentState) {
      case "Idle":
        if (event.type === "SWAP_REQUESTED") return "SwapRequested";
        if (event.type === "RESET") return "Idle";
        break;

      case "SwapRequested":
        if (event.type === "WITNESS_REQUIRED") return "SwapWitnessPending";
        if (event.type === "CANCEL") return "Denied";
        if (event.type === "RESET") return "Idle";
        break;

      case "SwapWitnessPending":
        if (event.type === "SMS_RECEIVED") return "SwapWitnessPending"; // Stay in state, update context
        if (event.type === "WITNESS_CONFIRMED" && event.confirmed) {
          return "ManagerApprovalPending";
        }
        if (event.type === "WITNESS_CONFIRMED" && !event.confirmed) {
          return "Denied";
        }
        if (event.type === "MANAGER_REVIEW_REQUIRED") {
          return "ManagerApprovalPending";
        }
        if (event.type === "CANCEL") return "Denied";
        if (event.type === "RESET") return "Idle";
        break;

      case "ManagerApprovalPending":
        if (event.type === "MANAGER_APPROVED") return "Approved";
        if (event.type === "MANAGER_DENIED") return "Denied";
        if (event.type === "CANCEL") return "Denied";
        if (event.type === "RESET") return "Idle";
        break;

      case "Approved":
        if (event.type === "RESET") return "Idle";
        // Why: Approved is terminal - no other transitions allowed except reset.
        break;

      case "Denied":
        if (event.type === "RESET") return "Idle";
        // Why: Denied is terminal - no other transitions allowed except reset.
        break;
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
    try {
      // Why: Create a dummy event to test transition validity.
      // This is a bit of a hack, but keeps the logic DRY.
      const dummyEvent = this.createDummyEvent(eventType);
      this.getNextState(dummyEvent);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Why: Helper to create minimal event objects for canTransition checks.
   * Only used internally for validation, not for actual transitions.
   */
  private createDummyEvent(eventType: SwapEvent["type"]): SwapEvent {
    switch (eventType) {
      case "SWAP_REQUESTED":
        return { type: "SWAP_REQUESTED", swapId: "", requesterId: "" };
      case "WITNESS_REQUIRED":
        return { type: "WITNESS_REQUIRED", witnessId: "" };
      case "SMS_RECEIVED":
        return { type: "SMS_RECEIVED", code: "", phoneNumber: "" };
      case "WITNESS_CONFIRMED":
        return { type: "WITNESS_CONFIRMED", witnessId: "", confirmed: true };
      case "MANAGER_REVIEW_REQUIRED":
        return { type: "MANAGER_REVIEW_REQUIRED", managerId: "" };
      case "MANAGER_APPROVED":
        return { type: "MANAGER_APPROVED", managerId: "" };
      case "MANAGER_DENIED":
        return { type: "MANAGER_DENIED", managerId: "", denialReason: "" };
      case "CANCEL":
        return { type: "CANCEL", reason: "" };
      case "RESET":
        return { type: "RESET" };
    }
  }
}

