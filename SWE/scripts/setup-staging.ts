/**
 * Why: Setup script for staging environment. Creates a new PostgreSQL schema
 * called 'staging' and duplicates the production schema structure. Then seeds
 * it with either production data (if < 1000 records) or 50 rows of edge-case
 * dummy data. This ensures staging is isolated from production.
 */

import { PrismaClient } from "@prisma/client";
import { randomUUID } from "crypto";

const prisma = new PrismaClient();

/**
 * Why: Normalize phone number to digits only for consistency
 */
function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * Why: Check if production has more than 1000 records
 */
async function shouldUseDummyData(): Promise<boolean> {
  const employeeCount = await prisma.employee.count();
  const shiftCount = await prisma.shift.count();
  const totalRecords = employeeCount + shiftCount;
  
  console.log(`📊 Production records: ${employeeCount} employees, ${shiftCount} shifts (total: ${totalRecords})`);
  return totalRecords > 1000;
}

/**
 * Why: Create staging schema and duplicate table structure
 */
async function createStagingSchema(): Promise<void> {
  console.log("🏗️  Creating staging schema...");
  
  // Create schema
  await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS staging;`);
  console.log("✅ Staging schema created");

  // Get all table names from production
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename 
    FROM pg_tables 
    WHERE schemaname = 'public'
    ORDER BY tablename;
  `;

  console.log(`📋 Duplicating ${tables.length} tables to staging...`);

  // Create tables in staging schema using LIKE (copies structure including constraints)
  for (const table of tables) {
    const tableName = table.tablename;
    try {
      // Use LIKE to copy table structure (columns, types, NOT NULL, defaults)
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS staging.${tableName} (LIKE public.${tableName} INCLUDING ALL);
      `);
      console.log(`  ✅ Created staging.${tableName}`);
    } catch (error: any) {
      // Table might already exist
      if (error?.message?.includes('already exists')) {
        console.log(`  ⚠️  staging.${tableName} already exists, skipping`);
      } else {
        console.error(`  ❌ Failed to create staging.${tableName}:`, error.message);
        throw error;
      }
    }
  }

  console.log("✅ Table structure duplicated to staging");
}

/**
 * Why: Generate edge-case dummy data for staging
 */
async function seedStagingWithDummyData(): Promise<void> {
  console.log("🌱 Seeding staging with edge-case dummy data...");

  // Use raw SQL for staging operations since Prisma is configured for public schema
  // We'll use prisma.$executeRawUnsafe with schema-qualified table names

  // Clear existing data using raw SQL
  await prisma.$executeRawUnsafe(`TRUNCATE staging.swap_requests CASCADE;`);
  await prisma.$executeRawUnsafe(`TRUNCATE staging.shifts CASCADE;`);
  await prisma.$executeRawUnsafe(`TRUNCATE staging.audit_logs CASCADE;`);
  await prisma.$executeRawUnsafe(`TRUNCATE staging.idempotency_keys CASCADE;`);
  await prisma.$executeRawUnsafe(`TRUNCATE staging.employees CASCADE;`);

  // Edge case 1: Employee with 0 shifts
  const employeeNoShiftsId = crypto.randomUUID();
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
    VALUES (
      '${employeeNoShiftsId}',
      'Zero Shifts Employee',
      'zero.shifts@staging.test',
      '${normalizePhone("5550000001")}',
      'nurse',
      NOW(),
      NOW()
    );
  `);

  // Edge case 2: Employee with >60 hours (overtime)
  const employeeOvertimeId = randomUUID();
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
    VALUES (
      '${employeeOvertimeId}',
      'Overtime Employee',
      'overtime@staging.test',
      '${normalizePhone("5550000002")}',
      'nurse',
      NOW(),
      NOW()
    );
  `);

  // Create 15 shifts for overtime employee (8 hours each = 120 hours)
  const baseDate = new Date();
  baseDate.setHours(0, 0, 0, 0);
  
  for (let i = 0; i < 15; i++) {
    const shiftDate = new Date(baseDate);
    shiftDate.setDate(shiftDate.getDate() + i);
    const startTime = new Date(shiftDate);
    startTime.setHours(7, 0, 0, 0);
    const endTime = new Date(shiftDate);
    endTime.setHours(15, 0, 0, 0);
    
    await prisma.$executeRawUnsafe(`
      INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
      VALUES (
        '${randomUUID()}',
        '${employeeOvertimeId}',
        '${startTime.toISOString()}',
        '${endTime.toISOString()}',
        'day',
        'scheduled',
        NOW(),
        NOW()
      );
    `);
  }

  // Edge case 3: Shifts crossing midnight
  const employeeMidnightId = randomUUID();
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
    VALUES (
      '${employeeMidnightId}',
      'Midnight Shift Employee',
      'midnight@staging.test',
      '${normalizePhone("5550000003")}',
      'nurse',
      NOW(),
      NOW()
    );
  `);

  for (let i = 0; i < 5; i++) {
    const shiftDate = new Date(baseDate);
    shiftDate.setDate(shiftDate.getDate() + i);
    const startTime = new Date(shiftDate);
    startTime.setHours(23, 0, 0, 0);
    const endTime = new Date(shiftDate);
    endTime.setDate(endTime.getDate() + 1);
    endTime.setHours(7, 0, 0, 0);
    
    await prisma.$executeRawUnsafe(`
      INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
      VALUES (
        '${randomUUID()}',
        '${employeeMidnightId}',
        '${startTime.toISOString()}',
        '${endTime.toISOString()}',
        'night',
        'scheduled',
        NOW(),
        NOW()
      );
    `);
  }

  // Edge case 4: Employee with swapped shifts
  const employeeSwappedId = randomUUID();
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
    VALUES (
      '${employeeSwappedId}',
      'Swapped Shifts Employee',
      'swapped@staging.test',
      '${normalizePhone("5550000004")}',
      'nurse',
      NOW(),
      NOW()
    );
  `);

  const swappedStartTime = new Date(baseDate);
  swappedStartTime.setHours(7, 0, 0, 0);
  const swappedEndTime = new Date(baseDate);
  swappedEndTime.setHours(15, 0, 0, 0);
  
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
    VALUES (
      '${randomUUID()}',
      '${employeeSwappedId}',
      '${swappedStartTime.toISOString()}',
      '${swappedEndTime.toISOString()}',
      'day',
      'swapped',
      NOW(),
      NOW()
    );
  `);

  // Edge case 5: Employee with cancelled shifts
  const employeeCancelledId = randomUUID();
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
    VALUES (
      '${employeeCancelledId}',
      'Cancelled Shifts Employee',
      'cancelled@staging.test',
      '${normalizePhone("5550000005")}',
      'doctor',
      NOW(),
      NOW()
    );
  `);

  const cancelledStartTime = new Date(baseDate);
  cancelledStartTime.setHours(15, 0, 0, 0);
  const cancelledEndTime = new Date(baseDate);
  cancelledEndTime.setHours(23, 0, 0, 0);
  
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
    VALUES (
      '${randomUUID()}',
      '${employeeCancelledId}',
      '${cancelledStartTime.toISOString()}',
      '${cancelledEndTime.toISOString()}',
      'evening',
      'cancelled',
      NOW(),
      NOW()
    );
  `);

  // Create additional employees to reach ~50 total records
  for (let i = 6; i <= 50; i++) {
    const empId = randomUUID();
    await prisma.$executeRawUnsafe(`
      INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
      VALUES (
        '${empId}',
        'Test Employee ${i}',
        'test${i}@staging.test',
        '${normalizePhone(`5550000${String(i).padStart(4, '0')}`)}',
        '${i % 3 === 0 ? "doctor" : "nurse"}',
        NOW(),
        NOW()
      );
    `);

    // Create a shift for this employee
    const shiftDate = new Date(baseDate);
    shiftDate.setDate(shiftDate.getDate() + (i % 7));
    const shiftStartTime = new Date(shiftDate);
    shiftStartTime.setHours(7 + (i % 3) * 8, 0, 0, 0);
    const shiftEndTime = new Date(shiftDate);
    shiftEndTime.setHours(15 + (i % 3) * 8, 0, 0, 0);
    const shiftType = i % 3 === 0 ? "day" : i % 3 === 1 ? "evening" : "night";
    
    await prisma.$executeRawUnsafe(`
      INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
      VALUES (
        '${randomUUID()}',
        '${empId}',
        '${shiftStartTime.toISOString()}',
        '${shiftEndTime.toISOString()}',
        '${shiftType}',
        'scheduled',
        NOW(),
        NOW()
      );
    `);
  }

  const finalEmployeeCount = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) as count FROM staging.employees;
  `;
  const finalShiftCount = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) as count FROM staging.shifts;
  `;

  console.log(`✅ Staging seeded with ${Number(finalEmployeeCount[0]?.count || 0)} employees and ${Number(finalShiftCount[0]?.count || 0)} shifts`);
  console.log(`   - Employee with 0 shifts: Zero Shifts Employee`);
  console.log(`   - Employee with >60 hours: Overtime Employee (15 shifts)`);
  console.log(`   - Employee with midnight shifts: Midnight Shift Employee`);
  console.log(`   - Employee with swapped shifts: Swapped Shifts Employee`);
  console.log(`   - Employee with cancelled shifts: Cancelled Shifts Employee`);
}

/**
 * Why: Copy production data to staging (if < 1000 records)
 */
async function copyProductionData(): Promise<void> {
  console.log("📋 Copying production data to staging...");

  // Copy employees using raw SQL
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.employees 
    SELECT * FROM public.employees;
  `);
  const employeeCount = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) as count FROM staging.employees;
  `;
  console.log(`  ✅ Copied ${Number(employeeCount[0]?.count || 0)} employees`);

  // Copy shifts
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.shifts 
    SELECT * FROM public.shifts;
  `);
  const shiftCount = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) as count FROM staging.shifts;
  `;
  console.log(`  ✅ Copied ${Number(shiftCount[0]?.count || 0)} shifts`);

  // Copy swap requests
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.swap_requests 
    SELECT * FROM public.swap_requests;
  `);
  const swapCount = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) as count FROM staging.swap_requests;
  `;
  console.log(`  ✅ Copied ${Number(swapCount[0]?.count || 0)} swap requests`);

  // Copy audit logs
  await prisma.$executeRawUnsafe(`
    INSERT INTO staging.audit_logs 
    SELECT * FROM public.audit_logs;
  `);
  const auditCount = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) as count FROM staging.audit_logs;
  `;
  console.log(`  ✅ Copied ${Number(auditCount[0]?.count || 0)} audit logs`);
}

async function main() {
  console.log("🚀 Starting staging environment setup...\n");

  try {
    // Step 1: Create staging schema and duplicate structure
    await createStagingSchema();

    // Step 2: Check if we should use dummy data or copy production
    const useDummyData = await shouldUseDummyData();

    if (useDummyData) {
      console.log("\n📦 Production has >1000 records, using dummy data...");
      await seedStagingWithDummyData();
    } else {
      console.log("\n📋 Production has ≤1000 records, copying production data...");
      await copyProductionData();
    }

    console.log("\n✅ Staging environment setup complete!");
    console.log("\n📝 Next steps:");
    console.log("   1. Update your .env to use staging schema:");
    console.log('      DATABASE_URL="postgresql://user:pass@host:port/db?schema=staging"');
    console.log("   2. Run verification queries (see scripts/verify-staging.sql)");
    console.log("   3. Test that staging edits don't affect production");

  } catch (error) {
    console.error("\n❌ Setup failed:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();

