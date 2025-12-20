/**
 * Why: Script to apply staging features (views and functions) to the database.
 * This reads the SQL file and executes it against the staging schema.
 */

import { PrismaClient } from "@prisma/client";
import { readFileSync } from "fs";
import { join } from "path";

const prisma = new PrismaClient();

async function applyStagingFeatures() {
  console.log("🚀 Applying staging features...\n");

  try {
    // Read the SQL file
    const sqlPath = join(process.cwd(), "scripts", "staging-features.sql");
    const sql = readFileSync(sqlPath, "utf-8");

    // Split by semicolons and execute each statement
    // Remove comments and empty lines
    const statements = sql
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith("--"));

    console.log(`📋 Executing ${statements.length} SQL statements...\n`);

    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i]!;
      
      // Skip if it's just a comment or whitespace
      if (statement.length < 10) continue;

      try {
        // Extract the object type (VIEW, FUNCTION, etc.) for logging
        const objectType = statement.match(/CREATE\s+(OR\s+REPLACE\s+)?(VIEW|FUNCTION|TABLE)/i)?.[2] || "STATEMENT";
        const objectName = statement.match(/(?:VIEW|FUNCTION|TABLE)\s+staging\.(\w+)/i)?.[1] || `#${i + 1}`;

        await prisma.$executeRawUnsafe(statement + ";");
        console.log(`  ✅ Created ${objectType}: staging.${objectName}`);
      } catch (error: any) {
        // If it's "already exists", that's okay (idempotent)
        if (error?.message?.includes("already exists")) {
          console.log(`  ⚠️  Object already exists, skipping`);
        } else {
          console.error(`  ❌ Error executing statement ${i + 1}:`, error.message);
          throw error;
        }
      }
    }

    console.log("\n✅ Staging features applied successfully!");
    console.log("\n📝 Next steps:");
    console.log("   1. Load test data: psql $DATABASE_URL -f scripts/staging-features-test-data.sql");
    console.log("   2. Run verification queries from scripts/staging-features-tests.md");
    console.log("   3. Test the views:");
    console.log("      - SELECT * FROM staging.shift_availability LIMIT 5;");
    console.log("      - SELECT * FROM staging.employee_weekly_workload LIMIT 5;");
    console.log("      - SELECT * FROM staging.compliance_risks LIMIT 5;");

  } catch (error) {
    console.error("\n❌ Failed to apply staging features:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

applyStagingFeatures();

