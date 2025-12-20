// test-token.ts
// Why: Test script to generate magic link tokens for accessing the swap page.
// Loads environment variables and generates a token for the first employee.

import { config } from "dotenv";
import { resolve } from "path";

// Why: Load environment variables from .env file before importing modules
// that depend on them (like Prisma which needs DATABASE_URL)
config({ path: resolve(process.cwd(), ".env") });

console.log("🚀 Script starting...");

async function main() {
  try {
    console.log("📦 Loading modules...");
    
    // Why: Dynamic imports to ensure env vars are loaded first
    const { generateSwapLink } = await import("./src/utils/tokens");
    const { prisma } = await import("./src/lib/prisma");
    
    console.log("✅ Modules loaded");
    console.log("🔍 Connecting to database...");
    
    // Get first employee from database
    const employee = await prisma.employee.findFirst({
      orderBy: { createdAt: "asc" },
    });
    
    if (!employee) {
      console.log("❌ No employees found. Run: npm run db:seed");
      await prisma.$disconnect();
      process.exit(1);
    }
    
    console.log(`✅ Found employee: ${employee.name} (${employee.id})`);
    console.log("🔑 Generating token...");
    
    const token = generateSwapLink(employee.id);
    const url = `http://localhost:3002/swap?token=${token}`;
    
    console.log("\n" + "=".repeat(60));
    console.log("✅ Magic Link Generated:");
    console.log("=".repeat(60));
    console.log(url);
    console.log("=".repeat(60));
    console.log(`\nEmployee: ${employee.name}`);
    console.log(`Email: ${employee.email}`);
    console.log(`\n📋 Copy this URL and open it in your browser!\n`);
    
    await prisma.$disconnect();
    console.log("✅ Database disconnected");
  } catch (error) {
    console.error("\n❌ Error occurred:");
    console.error(error);
    if (error instanceof Error) {
      console.error("\nError message:", error.message);
      if (error.stack) {
        console.error("\nStack trace:", error.stack);
      }
    }
    try {
      const { prisma } = await import("./src/lib/prisma");
      await prisma.$disconnect();
    } catch {
      // Ignore disconnect errors
    }
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Unhandled error:", error);
  process.exit(1);
});