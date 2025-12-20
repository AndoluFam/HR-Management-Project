/**
 * Why: Unit tests demonstrating state machine correctness. Tests cover:
 * 1. Valid transitions through the happy path
 * 2. Invalid transitions (should throw)
 * 3. Idempotency (same event twice has no effect)
 * 4. Context updates (data is preserved correctly)
 * 5. Terminal states (can't transition from Approved/Denied except RESET)
 */

import { describe, it, expect } from "@jest/globals";
import { SwapStateMachine } from "../state-machine";

describe("SwapStateMachine", () => {
  it("should start in Idle state", () => {
    const machine = new SwapStateMachine();
    const state = machine.getState();
    expect(state.state).toBe("Idle");
    expect(state.context.history).toHaveLength(1);
  });

  it("should transition from Idle to SwapRequested", () => {
    const machine = new SwapStateMachine();
    const newState = machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });

    expect(newState.state).toBe("SwapRequested");
    expect(newState.context.swapId).toBe("swap-123");
    expect(newState.context.requesterId).toBe("user-456");
  });

  it("should transition through full approval flow", () => {
    const machine = new SwapStateMachine();

    // Idle -> SwapRequested
    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });
    expect(machine.getState().state).toBe("SwapRequested");

    // SwapRequested -> SwapWitnessPending
    machine.transition({
      type: "WITNESS_REQUIRED",
      witnessId: "witness-789",
    });
    expect(machine.getState().state).toBe("SwapWitnessPending");
    expect(machine.getState().context.witnessId).toBe("witness-789");

    // SMS received (self-transition)
    machine.transition({
      type: "SMS_RECEIVED",
      code: "123456",
      phoneNumber: "+1234567890",
    });
    expect(machine.getState().state).toBe("SwapWitnessPending");
    expect(machine.getState().context.smsCode).toBe("123456");
    expect(machine.getState().context.phoneNumber).toBe("+1234567890");

    // SwapWitnessPending -> ManagerApprovalPending
    machine.transition({
      type: "WITNESS_CONFIRMED",
      witnessId: "witness-789",
      confirmed: true,
    });
    expect(machine.getState().state).toBe("ManagerApprovalPending");

    // ManagerApprovalPending -> Approved
    machine.transition({
      type: "MANAGER_APPROVED",
      managerId: "manager-999",
      approvalNotes: "Looks good",
    });
    expect(machine.getState().state).toBe("Approved");
    expect(machine.getState().context.managerId).toBe("manager-999");
    expect(machine.getState().context.approvalNotes).toBe("Looks good");
  });

  it("should handle denial flow", () => {
    const machine = new SwapStateMachine();

    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });

    machine.transition({
      type: "WITNESS_REQUIRED",
      witnessId: "witness-789",
    });

    machine.transition({
      type: "WITNESS_CONFIRMED",
      witnessId: "witness-789",
      confirmed: false,
    });

    expect(machine.getState().state).toBe("Denied");
  });

  it("should handle manager denial", () => {
    const machine = new SwapStateMachine();

    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });

    machine.transition({
      type: "WITNESS_REQUIRED",
      witnessId: "witness-789",
    });

    machine.transition({
      type: "MANAGER_REVIEW_REQUIRED",
      managerId: "manager-999",
    });

    machine.transition({
      type: "MANAGER_DENIED",
      managerId: "manager-999",
      denialReason: "Insufficient funds",
    });

    expect(machine.getState().state).toBe("Denied");
    expect(machine.getState().context.denialReason).toBe("Insufficient funds");
  });

  it("should throw on invalid transitions", () => {
    const machine = new SwapStateMachine();

    expect(() => {
      machine.transition({
        type: "MANAGER_APPROVED",
        managerId: "manager-999",
      });
    }).toThrow("Invalid transition");
  });

  it("should be idempotent - same event twice has no effect", () => {
    const machine = new SwapStateMachine();

    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });

    const state1 = machine.getState();
    const historyLength1 = state1.context.history.length;

    // Try same transition again (should be no-op)
    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });

    const state2 = machine.getState();
    expect(state2.state).toBe(state1.state);
    expect(state2.context.history.length).toBe(historyLength1);
  });

  it("should allow RESET from terminal states", () => {
    const machine = new SwapStateMachine();

    // Get to Approved
    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });
    machine.transition({
      type: "WITNESS_REQUIRED",
      witnessId: "witness-789",
    });
    machine.transition({
      type: "MANAGER_REVIEW_REQUIRED",
      managerId: "manager-999",
    });
    machine.transition({
      type: "MANAGER_APPROVED",
      managerId: "manager-999",
    });

    expect(machine.getState().state).toBe("Approved");

    // RESET should work
    machine.transition({ type: "RESET" });
    expect(machine.getState().state).toBe("Idle");
  });

  it("should prevent transitions from terminal states except RESET", () => {
    const machine = new SwapStateMachine();

    // Get to Approved
    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });
    machine.transition({
      type: "WITNESS_REQUIRED",
      witnessId: "witness-789",
    });
    machine.transition({
      type: "MANAGER_REVIEW_REQUIRED",
      managerId: "manager-999",
    });
    machine.transition({
      type: "MANAGER_APPROVED",
      managerId: "manager-999",
    });

    // Should throw on invalid transition
    expect(() => {
      machine.transition({
        type: "SWAP_REQUESTED",
        swapId: "swap-456",
        requesterId: "user-789",
      });
    }).toThrow("Invalid transition");
  });

  it("should track history correctly", () => {
    const machine = new SwapStateMachine();

    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });

    machine.transition({
      type: "WITNESS_REQUIRED",
      witnessId: "witness-789",
    });

    const state = machine.getState();
    expect(state.context.history).toHaveLength(3); // Idle, SwapRequested, SwapWitnessPending
    expect(state.context.history[0].state).toBe("Idle");
    expect(state.context.history[1].state).toBe("SwapRequested");
    expect(state.context.history[2].state).toBe("SwapWitnessPending");
  });

  it("should check if transition is possible", () => {
    const machine = new SwapStateMachine();

    expect(machine.canTransition("SWAP_REQUESTED")).toBe(true);
    expect(machine.canTransition("MANAGER_APPROVED")).toBe(false);

    machine.transition({
      type: "SWAP_REQUESTED",
      swapId: "swap-123",
      requesterId: "user-456",
    });

    expect(machine.canTransition("WITNESS_REQUIRED")).toBe(true);
    expect(machine.canTransition("SWAP_REQUESTED")).toBe(false);
  });
});

