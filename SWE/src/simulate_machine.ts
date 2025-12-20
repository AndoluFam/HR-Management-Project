/**
 * Why: Stress test script for SwapStateMachine. Tests three critical scenarios:
 * 1. Happy path (all valid transitions)
 * 2. Rejection path (peer denies)
 * 3. Illegal move (manager tries to approve before peer accepts)
 * 
 * This script ensures the state machine enforces business rules and prevents
 * invalid state transitions. Run this before deploying to production.
 */

import { SwapStateMachine } from "./lib/swap/state-machine";

console.log("🧪 Starting SwapStateMachine Stress Tests\n");
console.log("=" .repeat(60));

// ============================================================================
// SCENARIO A: The Happy Path
// ============================================================================
console.log("\n📋 SCENARIO A: The Happy Path");
console.log("-".repeat(60));

function scenarioA() {
  console.log("\n🟢 Initializing state machine...");
  const machine = new SwapStateMachine();
  console.log(`   Current State: ${machine.getState().state}`);

  // Step 1: Employee requests swap
  console.log("\n👤 Step 1: Employee requests swap");
  machine.transition({
    type: "SWAP_REQUESTED",
    swapId: "swap-happy-001",
    requesterId: "employee-123",
  });
  console.log(`   ✅ State: ${machine.getState().state}`);
  console.log(`   📝 Swap ID: ${machine.getState().context.swapId}`);
  console.log(`   👤 Requester: ${machine.getState().context.requesterId}`);

  // Step 2: System requires witness (peer)
  console.log("\n👥 Step 2: System requires peer witness");
  machine.transition({
    type: "WITNESS_REQUIRED",
    witnessId: "peer-456",
  });
  console.log(`   ✅ State: ${machine.getState().state}`);
  console.log(`   👥 Witness ID: ${machine.getState().context.witnessId}`);

  // Step 3: Peer accepts (witness confirms)
  console.log("\n✅ Step 3: Peer accepts (witness confirms)");
  machine.transition({
    type: "WITNESS_CONFIRMED",
    witnessId: "peer-456",
    confirmed: true,
  });
  console.log(`   ✅ State: ${machine.getState().state}`);
  console.log(`   ✅ Peer confirmed: true`);

  // Step 4: Manager approves
  console.log("\n👔 Step 4: Manager approves");
  machine.transition({
    type: "MANAGER_APPROVED",
    managerId: "manager-789",
    approvalNotes: "All checks passed, approved",
  });
  console.log(`   ✅ State: ${machine.getState().state}`);
  console.log(`   👔 Manager ID: ${machine.getState().context.managerId}`);
  console.log(`   📝 Notes: ${machine.getState().context.approvalNotes}`);

  // Final verification
  console.log("\n🎉 SCENARIO A RESULT:");
  const finalState = machine.getState();
  if (finalState.state === "Approved") {
    console.log("   ✅ SUCCESS: State machine reached APPROVED state");
    console.log(`   📊 Total state transitions: ${finalState.context.history.length}`);
  } else {
    console.log(`   ❌ FAILURE: Expected APPROVED, got ${finalState.state}`);
    throw new Error("Scenario A failed - did not reach APPROVED state");
  }

  return machine;
}

// ============================================================================
// SCENARIO B: The Rejection
// ============================================================================
console.log("\n\n📋 SCENARIO B: The Rejection");
console.log("-".repeat(60));

function scenarioB() {
  console.log("\n🟢 Initializing state machine...");
  const machine = new SwapStateMachine();
  console.log(`   Current State: ${machine.getState().state}`);

  // Step 1: Employee requests swap
  console.log("\n👤 Step 1: Employee requests swap");
  machine.transition({
    type: "SWAP_REQUESTED",
    swapId: "swap-reject-002",
    requesterId: "employee-123",
  });
  console.log(`   ✅ State: ${machine.getState().state}`);

  // Step 2: System requires witness (peer)
  console.log("\n👥 Step 2: System requires peer witness");
  machine.transition({
    type: "WITNESS_REQUIRED",
    witnessId: "peer-456",
  });
  console.log(`   ✅ State: ${machine.getState().state}`);

  // Step 3: Peer denies (witness confirms false)
  console.log("\n❌ Step 3: Peer denies (witness confirms false)");
  machine.transition({
    type: "WITNESS_CONFIRMED",
    witnessId: "peer-456",
    confirmed: false,
  });
  console.log(`   ✅ State: ${machine.getState().state}`);
  console.log(`   ❌ Peer confirmed: false`);

  // Final verification
  console.log("\n🎉 SCENARIO B RESULT:");
  const finalState = machine.getState();
  if (finalState.state === "Denied") {
    console.log("   ✅ SUCCESS: State machine reached DENIED state");
    console.log(`   📊 Total state transitions: ${finalState.context.history.length}`);
  } else {
    console.log(`   ❌ FAILURE: Expected DENIED, got ${finalState.state}`);
    throw new Error("Scenario B failed - did not reach DENIED state");
  }

  return machine;
}

// ============================================================================
// SCENARIO C: The Illegal Move (CRITICAL TEST)
// ============================================================================
console.log("\n\n📋 SCENARIO C: The Illegal Move (CRITICAL TEST)");
console.log("-".repeat(60));

function scenarioC() {
  console.log("\n🟢 Initializing state machine...");
  const machine = new SwapStateMachine();
  console.log(`   Current State: ${machine.getState().state}`);

  // Step 1: Employee requests swap
  console.log("\n👤 Step 1: Employee requests swap");
  machine.transition({
    type: "SWAP_REQUESTED",
    swapId: "swap-illegal-003",
    requesterId: "employee-123",
  });
  console.log(`   ✅ State: ${machine.getState().state}`);
  console.log(`   ⚠️  Current state is: ${machine.getState().state}`);
  console.log(`   ⚠️  Manager approval requires state: ManagerApprovalPending`);

  // Step 2: Manager tries to approve IMMEDIATELY (ILLEGAL MOVE)
  console.log("\n🛡️  Step 2: Manager attempts to approve IMMEDIATELY (ILLEGAL MOVE)");
  console.log("   🚨 This should FAIL - manager cannot approve before peer accepts!");

  try {
    machine.transition({
      type: "MANAGER_APPROVED",
      managerId: "manager-789",
      approvalNotes: "Trying to bypass peer approval",
    });

    // If we get here, the illegal move succeeded - THIS IS A CRITICAL BUG
    console.log("\n❌ CRITICAL BUG: Manager bypassed rules!");
    console.log(`   ❌ State after illegal move: ${machine.getState().state}`);
    console.log("   ❌ The state machine allowed an invalid transition!");
    console.log("   ❌ This is a SECURITY VULNERABILITY - managers can bypass peer approval!");
    throw new Error(
      "❌ CRITICAL BUG: Manager bypassed rules. State machine failed to prevent illegal transition from SwapRequested to Approved."
    );
  } catch (error) {
    // This is what we WANT to happen - the illegal move should be blocked
    if (error instanceof Error && error.message.includes("Invalid transition")) {
      console.log("\n   ✅ System correctly blocked premature approval.");
      console.log(`   🛡️  Error message: ${error.message}`);
      console.log(`   ✅ State remains: ${machine.getState().state}`);
      console.log("\n🎉 SCENARIO C RESULT:");
      console.log("   ✅ SUCCESS: State machine correctly prevented illegal transition");
      console.log("   ✅ Security check PASSED - managers cannot bypass peer approval");
    } else {
      // Unexpected error - rethrow it
      console.log("\n   ⚠️  Unexpected error occurred:");
      console.log(`   ${error}`);
      throw error;
    }
  }

  return machine;
}

// ============================================================================
// RUN ALL SCENARIOS
// ============================================================================
function runAllTests() {
  try {
    console.log("\n🚀 Running all stress tests...\n");

    // Run Scenario A
    scenarioA();

    // Run Scenario B
    scenarioB();

    // Run Scenario C (the critical test)
    scenarioC();

    // Final summary
    console.log("\n\n" + "=".repeat(60));
    console.log("📊 FINAL TEST SUMMARY");
    console.log("=".repeat(60));
    console.log("✅ Scenario A (Happy Path): PASSED");
    console.log("✅ Scenario B (Rejection): PASSED");
    console.log("✅ Scenario C (Illegal Move): PASSED");
    console.log("\n🎉 ALL TESTS PASSED - State machine is secure!");
    console.log("🛡️  The state machine correctly enforces business rules.");
    console.log("=".repeat(60) + "\n");
  } catch (error) {
    console.log("\n\n" + "=".repeat(60));
    console.log("❌ TEST FAILURE");
    console.log("=".repeat(60));
    console.log(`Error: ${error instanceof Error ? error.message : String(error)}`);
    console.log("\n🔴 CRITICAL: State machine has a security vulnerability!");
    console.log("=".repeat(60) + "\n");
    // Why: Re-throw error to exit with non-zero code when run via tsx/node
    throw error;
  }
}

// Execute tests
runAllTests();

