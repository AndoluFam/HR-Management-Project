/**
 * Why: Seed script populates the database with realistic test data. Creates employees,
 * a 2-week schedule of shifts, and demonstrates the data structure. This is run
 * via `npm run db:seed` after migrations. Using tsx to run TypeScript directly.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Why: Normalize phone number to digits only. Removes all non-digit characters
 * to ensure consistent storage format. This matches the Employee model constraint.
 */
function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * Why: Generate shifts for a 2-week period. Creates realistic shift patterns:
 * - Day shifts: 7 AM - 3 PM
 * - Evening shifts: 3 PM - 11 PM
 * - Night shifts: 11 PM - 7 AM
 * - Weekend shifts: Same times but marked as weekend
 */
function generateShifts(
  employees: Array<{ id: string }>,
  startDate: Date
): Array<{
  employeeId: string;
  startTime: Date;
  endTime: Date;
  shiftType: string;
}> {
  const shifts: Array<{
    employeeId: string;
    startTime: Date;
    endTime: Date;
    shiftType: string;
  }> = [];

  // Shift patterns: [day, evening, night]
  const shiftPatterns = [
    { type: "day", startHour: 7, endHour: 15 },
    { type: "evening", startHour: 15, endHour: 23 },
    { type: "night", startHour: 23, endHour: 7 },
  ];

  // Generate 14 days (2 weeks)
  for (let day = 0; day < 14; day++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(currentDate.getDate() + day);
    const isWeekend = currentDate.getDay() === 0 || currentDate.getDay() === 6;

    // Rotate employees through shifts
    shiftPatterns.forEach((pattern, shiftIndex) => {
      const employeeIndex = (day * 3 + shiftIndex) % employees.length;
      const employee = employees[employeeIndex]!;

      const startTime = new Date(currentDate);
      startTime.setHours(pattern.startHour, 0, 0, 0);

      const endTime = new Date(currentDate);
      if (pattern.endHour < pattern.startHour) {
        // Night shift spans midnight
        endTime.setDate(endTime.getDate() + 1);
      }
      endTime.setHours(pattern.endHour, 0, 0, 0);

      shifts.push({
        employeeId: employee.id,
        startTime,
        endTime,
        shiftType: isWeekend ? `weekend_${pattern.type}` : pattern.type,
      });
    });
  }

  return shifts;
}

async function main() {
  console.log("🌱 Starting seed...");

  // Clear existing data (for idempotency)
  console.log("🧹 Clearing existing data...");
  await prisma.swapRequest.deleteMany();
  await prisma.shift.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.idempotencyKey.deleteMany();
  await prisma.employee.deleteMany();

  // Create employees
  console.log("👥 Creating employees...");
  const employees = await Promise.all([
    prisma.employee.create({
      data: {
        name: "Alice Johnson",
        email: "alice.johnson@hospital.com",
        phone: normalizePhone("+1 (555) 123-4567"),
        role: "nurse",
      },
    }),
    prisma.employee.create({
      data: {
        name: "Bob Smith",
        email: "bob.smith@hospital.com",
        phone: normalizePhone("555-234-5678"),
        role: "nurse",
      },
    }),
    prisma.employee.create({
      data: {
        name: "Carol Williams",
        email: "carol.williams@hospital.com",
        phone: normalizePhone("(555) 345-6789"),
        role: "nurse",
      },
    }),
    prisma.employee.create({
      data: {
        name: "David Brown",
        email: "david.brown@hospital.com",
        phone: normalizePhone("555.456.7890"),
        role: "doctor",
      },
    }),
    prisma.employee.create({
      data: {
        name: "Eva Davis",
        email: "eva.davis@hospital.com",
        phone: normalizePhone("5555678901"),
        role: "nurse",
      },
    }),
    prisma.employee.create({
      data: {
        name: "Frank Miller",
        email: "frank.miller@hospital.com",
        phone: normalizePhone("+15556789012"),
        role: "doctor",
      },
    }),
  ]);

  console.log(`✅ Created ${employees.length} employees`);

  // Generate 2-week schedule starting from today
  const startDate = new Date();
  startDate.setHours(0, 0, 0, 0); // Start at midnight

  console.log("📅 Generating 2-week schedule...");
  const shiftsData = generateShifts(employees, startDate);

  // Create shifts in batches for better performance
  const batchSize = 50;
  for (let i = 0; i < shiftsData.length; i += batchSize) {
    const batch = shiftsData.slice(i, i + batchSize);
    await prisma.shift.createMany({
      data: batch,
    });
  }

  const shifts = await prisma.shift.findMany();
  console.log(`✅ Created ${shifts.length} shifts`);

  // Create a sample swap request (in Idle state)
  console.log("🔄 Creating sample swap request...");
  if (shifts.length >= 2) {
    await prisma.swapRequest.create({
      data: {
        requesterShiftId: shifts[0]!.id,
        receiverShiftId: shifts[1]!.id,
        requesterId: shifts[0]!.employeeId,
        receiverId: shifts[1]!.employeeId,
        state: "Idle",
        context: {
          timestamp: Date.now(),
          history: [
            {
              state: "Idle",
              timestamp: Date.now(),
              event: "RESET",
            },
          ],
        },
      },
    });
    console.log("✅ Created sample swap request");
  }

  // Create sample audit log entries
  console.log("📝 Creating audit log entries...");
  await prisma.auditLog.createMany({
    data: [
      {
        entityType: "Employee",
        entityId: employees[0]!.id,
        action: "created",
        newState: "active",
        metadata: {
          source: "seed",
        },
      },
      {
        entityType: "Shift",
        entityId: shifts[0]!.id,
        action: "created",
        newState: "scheduled",
        metadata: {
          source: "seed",
        },
      },
    ],
  });
  console.log("✅ Created audit log entries");

  console.log("\n🎉 Seed completed successfully!");
  console.log(`\n📊 Summary:`);
  console.log(`   - Employees: ${employees.length}`);
  console.log(`   - Shifts: ${shifts.length}`);
  console.log(`   - Swap Requests: 1`);
  console.log(`   - Audit Logs: 2`);
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

