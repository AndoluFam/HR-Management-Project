/**
 * Why: TypeScript script to verify staging environment setup.
 * Runs verification queries and reports on schema isolation.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function verifyStaging() {
  console.log("🔍 Verifying staging environment setup...\n");

  try {
    // 1. Verify staging schema exists
    const schemas = await prisma.$queryRaw<Array<{ schema_name: string }>>`
      SELECT schema_name 
      FROM information_schema.schemata 
      WHERE schema_name = 'staging';
    `;

    if (schemas.length === 0) {
      console.error("❌ Staging schema does not exist!");
      return;
    }
    console.log("✅ Staging schema exists");

    // 2. Compare table counts
    const prodTables = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
    `;

    const stagingTables = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count
      FROM information_schema.tables 
      WHERE table_schema = 'staging' AND table_type = 'BASE TABLE';
    `;

    const prodCount = Number(prodTables[0]?.count || 0);
    const stagingCount = Number(stagingTables[0]?.count || 0);

    console.log(`\n📊 Table counts:`);
    console.log(`   Production: ${prodCount} tables`);
    console.log(`   Staging: ${stagingCount} tables`);

    if (prodCount !== stagingCount) {
      console.warn("⚠️  Warning: Table counts don't match!");
    } else {
      console.log("✅ Table counts match");
    }

    // 3. Verify data isolation
    const prodEmployees = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count FROM public.employees;
    `;
    const stagingEmployees = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count FROM staging.employees;
    `;

    const prodShifts = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count FROM public.shifts;
    `;
    const stagingShifts = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count FROM staging.shifts;
    `;

    console.log(`\n📊 Data counts:`);
    console.log(`   Production: ${Number(prodEmployees[0]?.count || 0)} employees, ${Number(prodShifts[0]?.count || 0)} shifts`);
    console.log(`   Staging: ${Number(stagingEmployees[0]?.count || 0)} employees, ${Number(stagingShifts[0]?.count || 0)} shifts`);

    // 4. Check edge cases in staging
    const zeroShifts = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count
      FROM staging.employees e
      LEFT JOIN staging.shifts s ON e.id = s."employeeId"
      WHERE s.id IS NULL;
    `;

    const midnightShifts = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count
      FROM staging.shifts
      WHERE DATE("startTime") < DATE("endTime");
    `;

    console.log(`\n🔍 Edge cases in staging:`);
    console.log(`   Employees with 0 shifts: ${Number(zeroShifts[0]?.count || 0)}`);
    console.log(`   Shifts crossing midnight: ${Number(midnightShifts[0]?.count || 0)}`);

    // 5. Test isolation
    console.log(`\n🧪 Testing isolation...`);
    const testEmail = `isolation.test.${Date.now()}@staging.test`;
    
    // Insert into staging
    await prisma.$executeRawUnsafe(`
      INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
      VALUES (
        gen_random_uuid(),
        'Test Isolation Employee',
        '${testEmail}',
        '9999999999',
        'nurse',
        NOW(),
        NOW()
      );
    `);

    // Check staging
    const inStaging = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count 
      FROM staging.employees 
      WHERE email = '${testEmail}';
    `;

    // Check production
    const inProduction = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count 
      FROM public.employees 
      WHERE email = '${testEmail}';
    `;

    // Cleanup
    await prisma.$executeRawUnsafe(`
      DELETE FROM staging.employees WHERE email = '${testEmail}';
    `);

    if (Number(inStaging[0]?.count || 0) === 1 && Number(inProduction[0]?.count || 0) === 0) {
      console.log("✅ Isolation test passed: Staging edits don't affect production");
    } else {
      console.error("❌ Isolation test failed!");
    }

    console.log("\n✅ Verification complete!");

  } catch (error) {
    console.error("❌ Verification failed:", error);
    throw error;
  }
}

verifyStaging()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

