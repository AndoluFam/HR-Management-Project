/**
 * Why: Example usage demonstrating how to use the SwapStateMachine.
 * This shows the typical flow and how to handle state transitions in practice.
 * No database code - pure state machine logic.
 */

import { SwapStateMachine } from "./state-machine";

/**
 * Example: Happy path - swap gets approved
 */
export function exampleApprovedFlow() {
  const machine = new SwapStateMachine();

  // 1. User requests swap
  machine.transition({
    type: "SWAP_REQUESTED",
    swapId: "swap-abc123",
    requesterId: "user-456",
  });
  console.log("State:", machine.getState().state); // "SwapRequested"

  // 2. System requires witness
  machine.transition({
    type: "WITNESS_REQUIRED",
    witnessId: "witness-789",
  });
  console.log("State:", machine.getState().state); // "SwapWitnessPending"

  // 3. SMS code received
  machine.transition({
    type: "SMS_RECEIVED",
    code: "123456",
    phoneNumber: "+1234567890",
  });
  console.log("SMS Code:", machine.getState().context.smsCode);

  // 4. Witness confirms
  machine.transition({
    type: "WITNESS_CONFIRMED",
    witnessId: "witness-789",
    confirmed: true,
  });
  console.log("State:", machine.getState().state); // "ManagerApprovalPending"

  // 5. Manager approves
  machine.transition({
    type: "MANAGER_APPROVED",
    managerId: "manager-999",
    approvalNotes: "All checks passed",
  });
  console.log("State:", machine.getState().state); // "Approved"

  return machine.getState();
}

/**
 * Example: Denial flow - witness denies
 */
export function exampleDenialFlow() {
  const machine = new SwapStateMachine();

  machine.transition({
    type: "SWAP_REQUESTED",
    swapId: "swap-xyz789",
    requesterId: "user-123",
  });

  machine.transition({
    type: "WITNESS_REQUIRED",
    witnessId: "witness-456",
  });

  // Witness denies
  machine.transition({
    type: "WITNESS_CONFIRMED",
    witnessId: "witness-456",
    confirmed: false,
  });

  console.log("State:", machine.getState().state); // "Denied"
  return machine.getState();
}

/**
 * Example: Check if transition is allowed (for UI state)
 */
export function exampleCanTransition() {
  const machine = new SwapStateMachine();

  // In Idle state
  console.log("Can request swap?", machine.canTransition("SWAP_REQUESTED")); // true
  console.log("Can approve?", machine.canTransition("MANAGER_APPROVED")); // false

  machine.transition({
    type: "SWAP_REQUESTED",
    swapId: "swap-123",
    requesterId: "user-456",
  });

  // In SwapRequested state
  console.log("Can require witness?", machine.canTransition("WITNESS_REQUIRED")); // true
  console.log("Can request swap again?", machine.canTransition("SWAP_REQUESTED")); // false
}

/**
 * Example: Idempotency - same event twice
 */
export function exampleIdempotency() {
  const machine = new SwapStateMachine();

  const state1 = machine.transition({
    type: "SWAP_REQUESTED",
    swapId: "swap-123",
    requesterId: "user-456",
  });

  // Same event again - should be no-op
  const state2 = machine.transition({
    type: "SWAP_REQUESTED",
    swapId: "swap-123",
    requesterId: "user-456",
  });

  console.log("States equal?", state1.state === state2.state); // true
  console.log("History unchanged?", state1.context.history.length === state2.context.history.length); // true
}

/**
 * Example: Reset from terminal state
 */
export function exampleReset() {
  const machine = new SwapStateMachine();

  // Get to Approved state
  machine.transition({ type: "SWAP_REQUESTED", swapId: "swap-1", requesterId: "user-1" });
  machine.transition({ type: "WITNESS_REQUIRED", witnessId: "witness-1" });
  machine.transition({ type: "MANAGER_REVIEW_REQUIRED", managerId: "manager-1" });
  machine.transition({ type: "MANAGER_APPROVED", managerId: "manager-1" });

  console.log("Before reset:", machine.getState().state); // "Approved"

  // Reset to Idle
  machine.transition({ type: "RESET" });

  console.log("After reset:", machine.getState().state); // "Idle"
  console.log("Context cleared:", !machine.getState().context.swapId); // true
}

