/**
 * Why: Test-driven development for SwapService. This test defines the expected
 * behavior BEFORE implementation. Tests the full swap flow: create request,
 * witness accepts, manager approves. Verifies state machine transitions,
 * database updates, and audit log creation.
 */

import { PrismaClient } from "@prisma/client";
import { SwapService } from "../swap-service";
import type { SwapState } from "../types";

const prisma = new PrismaClient();

describe("SwapService - Full Swap Flow", () => {
  let alice: { id: string; name: string };
  let bob: { id: string; name: string };
  let manager: { id: string; name: string };
  let aliceShift: { id: string; employeeId: string; startTime: Date };
  let bobShift: { id: string; employeeId: string; startTime: Date };
  let swapService: SwapService;

  beforeAll(async () => {
    // Why: Set up test data - create employees and shifts for the test
    alice = await prisma.employee.create({
      data: {
        name: "Alice Test",
        email: "alice.test@hospital.com",
        phone: "5551111111",
        role: "nurse",
      },
    });

    bob = await prisma.employee.create({
      data: {
        name: "Bob Test",
        email: "bob.test@hospital.com",
        phone: "5552222222",
        role: "nurse",
      },
    });

    manager = await prisma.employee.create({
      data: {
        name: "Manager Test",
        email: "manager.test@hospital.com",
        phone: "5553333333",
        role: "admin",
      },
    });

    // Create shifts for Alice and Bob
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(7, 0, 0, 0);

    const dayAfter = new Date();
    dayAfter.setDate(dayAfter.getDate() + 2);
    dayAfter.setHours(7, 0, 0, 0);

    aliceShift = await prisma.shift.create({
      data: {
        employeeId: alice.id,
        startTime: tomorrow,
        endTime: new Date(tomorrow.getTime() + 8 * 60 * 60 * 1000), // 8 hours
        shiftType: "day",
        status: "scheduled",
      },
    });

    bobShift = await prisma.shift.create({
      data: {
        employeeId: bob.id,
        startTime: dayAfter,
        endTime: new Date(dayAfter.getTime() + 8 * 60 * 60 * 1000),
        shiftType: "day",
        status: "scheduled",
      },
    });

    swapService = new SwapService(prisma);
  });

  afterAll(async () => {
    // Why: Clean up test data after all tests complete
    await prisma.swapRequest.deleteMany({
      where: {
        requesterShiftId: { in: [aliceShift.id, bobShift.id] },
      },
    });
    await prisma.auditLog.deleteMany({
      where: {
        entityType: "SwapRequest",
      },
    });
    await prisma.shift.deleteMany({
      where: {
        id: { in: [aliceShift.id, bobShift.id] },
      },
    });
    await prisma.employee.deleteMany({
      where: {
        id: { in: [alice.id, bob.id, manager.id] },
      },
    });
    await prisma.$disconnect();
  });

  describe("Full Swap Flow: Alice requests -> Bob accepts -> Manager approves", () => {
    let swapRequestId: string;

    it("Step 1: Alice creates swap request", async () => {
      // Why: Test createRequest method. Alice requests to swap her shift with Bob's shift.
      const result = await swapService.createRequest({
        requesterShiftId: aliceShift.id,
        receiverShiftId: bobShift.id,
        requesterId: alice.id,
      });

      expect(result).toBeDefined();
      expect(result.id).toBeDefined();
      swapRequestId = result.id;

      // Verify SwapRequest in database
      const swapRequest = await prisma.swapRequest.findUnique({
        where: { id: swapRequestId },
      });

      expect(swapRequest).toBeDefined();
      expect(swapRequest?.state).toBe("SwapRequested");
      expect(swapRequest?.requesterId).toBe(alice.id);
      expect(swapRequest?.requesterShiftId).toBe(aliceShift.id);
      expect(swapRequest?.receiverShiftId).toBe(bobShift.id);
      expect(swapRequest?.receiverId).toBeNull(); // Not set until witness accepts

      // Verify AuditLog entry
      const auditLog = await prisma.auditLog.findFirst({
        where: {
          entityType: "SwapRequest",
          entityId: swapRequestId,
          action: "state_transition",
        },
        orderBy: { createdAt: "desc" },
      });

      expect(auditLog).toBeDefined();
      expect(auditLog?.oldState).toBe("Idle");
      expect(auditLog?.newState).toBe("SwapRequested");
    });

    it("Step 2: Bob (witness) accepts the swap request", async () => {
      // Why: Test witnessAccept method. Bob accepts the swap, moving state to SwapWitnessPending.
      // First, require witness (moves to SwapWitnessPending)
      let result = await swapService.witnessAccept({
        swapRequestId,
        witnessId: bob.id,
        confirmed: true,
      });

      expect(result).toBeDefined();
      expect(result.state).toBe("SwapWitnessPending");

      // Verify SwapRequest state updated
      const swapRequest = await prisma.swapRequest.findUnique({
        where: { id: swapRequestId },
      });

      expect(swapRequest?.state).toBe("SwapWitnessPending");
      expect(swapRequest?.receiverId).toBe(bob.id);

      // Verify AuditLog entry
      const auditLog = await prisma.auditLog.findFirst({
        where: {
          entityType: "SwapRequest",
          entityId: swapRequestId,
          action: "state_transition",
          newState: "SwapWitnessPending",
        },
        orderBy: { createdAt: "desc" },
      });

      expect(auditLog).toBeDefined();
      expect(auditLog?.oldState).toBe("SwapRequested");
      expect(auditLog?.newState).toBe("SwapWitnessPending");
      expect(auditLog?.userId).toBe(bob.id);

      // Step 2b: Bob confirms witness (moves to ManagerApprovalPending)
      result = await swapService.witnessAccept({
        swapRequestId,
        witnessId: bob.id,
        confirmed: true,
      });

      expect(result.state).toBe("ManagerApprovalPending");
    });

    it("Step 3: Manager approves the swap", async () => {
      // Why: Test managerApprove method. Manager approves, moving state to Approved.
      const result = await swapService.managerApprove({
        swapRequestId,
        managerId: manager.id,
        approvalNotes: "Approved for testing",
      });

      expect(result).toBeDefined();
      expect(result.state).toBe("Approved");

      // Verify SwapRequest state updated
      const swapRequest = await prisma.swapRequest.findUnique({
        where: { id: swapRequestId },
      });

      expect(swapRequest?.state).toBe("Approved");

      // Verify context updated with approval notes
      const context = swapRequest?.context as {
        approvalNotes?: string;
        managerId?: string;
      };
      expect(context.approvalNotes).toBe("Approved for testing");
      expect(context.managerId).toBe(manager.id);

      // Verify AuditLog entry
      const auditLog = await prisma.auditLog.findFirst({
        where: {
          entityType: "SwapRequest",
          entityId: swapRequestId,
          action: "state_transition",
          newState: "Approved",
        },
        orderBy: { createdAt: "desc" },
      });

      expect(auditLog).toBeDefined();
      expect(auditLog?.oldState).toBe("ManagerApprovalPending");
      expect(auditLog?.newState).toBe("Approved");
      expect(auditLog?.userId).toBe(manager.id);
    });

    it("Final verification: Complete state transition history", async () => {
      // Why: Verify the complete audit trail shows all state transitions in order.
      const auditLogs = await prisma.auditLog.findMany({
        where: {
          entityType: "SwapRequest",
          entityId: swapRequestId,
          action: "state_transition",
        },
        orderBy: { createdAt: "asc" },
      });

      expect(auditLogs.length).toBeGreaterThanOrEqual(3);

      // Verify state progression
      const states = auditLogs.map((log) => log.newState);
      expect(states).toContain("SwapRequested");
      expect(states).toContain("SwapWitnessPending");
      expect(states).toContain("Approved");
    });
  });

  describe("Error cases", () => {
    it("should throw error if swap request not found", async () => {
      await expect(
        swapService.witnessAccept({
          swapRequestId: "non-existent-id",
          witnessId: bob.id,
          confirmed: true,
        })
      ).rejects.toThrow();
    });

    it("should throw error if invalid state transition attempted", async () => {
      // Why: Create new shifts for this test to avoid unique constraint violations
      const testShift1 = await prisma.shift.create({
        data: {
          employeeId: alice.id,
          startTime: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000), // 10 days from now
          endTime: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000 + 8 * 60 * 60 * 1000),
          shiftType: "day",
          status: "scheduled",
        },
      });

      const testShift2 = await prisma.shift.create({
        data: {
          employeeId: bob.id,
          startTime: new Date(Date.now() + 11 * 24 * 60 * 60 * 1000), // 11 days from now
          endTime: new Date(Date.now() + 11 * 24 * 60 * 60 * 1000 + 8 * 60 * 60 * 1000),
          shiftType: "day",
          status: "scheduled",
        },
      });

      // Create a swap request (will be in SwapRequested state)
      const swapRequest = await swapService.createRequest({
        requesterShiftId: testShift1.id,
        receiverShiftId: testShift2.id,
        requesterId: alice.id,
      });

      // Try to approve directly (should fail - needs to be in ManagerApprovalPending state)
      await expect(
        swapService.managerApprove({
          swapRequestId: swapRequest.id,
          managerId: manager.id,
        })
      ).rejects.toThrow("Cannot approve swap request in state");

      // Clean up
      await prisma.swapRequest.delete({
        where: { id: swapRequest.id },
      });
      await prisma.shift.deleteMany({
        where: { id: { in: [testShift1.id, testShift2.id] } },
      });
    });
  });
});

