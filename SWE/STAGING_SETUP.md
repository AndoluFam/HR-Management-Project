# Staging Environment Setup Guide

This guide explains how to set up and verify a staging environment that is isolated from production.

## Overview

The staging environment uses PostgreSQL **schemas** (namespaces) to isolate staging data from production. Both environments share the same database but use different schemas:
- **Production**: Uses `public` schema (default)
- **Staging**: Uses `staging` schema

## Prerequisites

1. PostgreSQL database with production data
2. `DATABASE_URL` environment variable set
3. `psql` command-line tool installed (for SQL verification)
4. Node.js and npm installed

## Setup Instructions

### Step 1: Run the Setup Script

```bash
npm run staging:setup
```

This script will:
1. Create a `staging` schema in your database
2. Duplicate all table structures from production to staging
3. Check if production has >1000 records:
   - **If >1000 records**: Generate 50 rows of edge-case dummy data
   - **If ≤1000 records**: Copy production data to staging

### Step 2: Verify Setup

Run the verification script:

```bash
npm run staging:verify
```

Or use SQL directly:

```bash
psql $DATABASE_URL -f scripts/verify-staging.sql
```

## Edge Cases Included in Dummy Data

When generating dummy data (>1000 records), the script creates:

1. **Employee with 0 shifts** - Tests empty state handling
2. **Employee with >60 hours** - Tests overtime scenarios (15 shifts = 120 hours)
3. **Shifts crossing midnight** - Tests night shifts that span two days
4. **Swapped shifts** - Tests shift status handling
5. **Cancelled shifts** - Tests different shift statuses
6. **Various shift types** - Day, evening, night, weekend shifts

## Using Staging Environment

### Option 1: Environment Variable

Update your `.env` file to use staging schema:

```env
DATABASE_URL="postgresql://user:password@host:port/database?schema=staging"
```

### Option 2: Prisma Client with Custom Schema

Create a separate Prisma client instance:

```typescript
import { PrismaClient } from "@prisma/client";

const stagingPrisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL?.replace(/schema=public/, "schema=staging"),
    },
  },
});
```

## Verification Queries

### 1. Verify Schema Isolation

```sql
-- Check that staging schema exists
SELECT schema_name FROM information_schema.schemata WHERE schema_name = 'staging';

-- Compare table counts
SELECT 
  'Production' as env, COUNT(*) as tables
FROM information_schema.tables WHERE table_schema = 'public'
UNION ALL
SELECT 
  'Staging' as env, COUNT(*) as tables
FROM information_schema.tables WHERE table_schema = 'staging';
```

### 2. Verify Data Isolation

```sql
-- Count records in each schema
SELECT 'Production Employees' as metric, COUNT(*) FROM public.employees
UNION ALL
SELECT 'Staging Employees', COUNT(*) FROM staging.employees
UNION ALL
SELECT 'Production Shifts', COUNT(*) FROM public.shifts
UNION ALL
SELECT 'Staging Shifts', COUNT(*) FROM staging.shifts;
```

### 3. Test Isolation (Safe - Uses Transaction)

```sql
BEGIN;
  -- Insert test record in staging
  INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
  VALUES (gen_random_uuid(), 'Test', 'test@staging.test', '9999999999', 'nurse', NOW(), NOW());
  
  -- Verify it's in staging
  SELECT COUNT(*) FROM staging.employees WHERE email = 'test@staging.test';
  
  -- Verify it's NOT in production
  SELECT COUNT(*) FROM public.employees WHERE email = 'test@staging.test';
ROLLBACK;
```

### 4. Check Edge Cases in Staging

```sql
-- Employees with 0 shifts
SELECT COUNT(*) 
FROM staging.employees e
LEFT JOIN staging.shifts s ON e.id = s."employeeId"
WHERE s.id IS NULL;

-- Employees with >60 hours
SELECT e.name, SUM(EXTRACT(EPOCH FROM (s."endTime" - s."startTime")) / 3600) as hours
FROM staging.employees e
JOIN staging.shifts s ON e.id = s."employeeId"
WHERE s.status = 'scheduled'
GROUP BY e.id, e.name
HAVING SUM(EXTRACT(EPOCH FROM (s."endTime" - s."startTime")) / 3600) > 60;

-- Shifts crossing midnight
SELECT COUNT(*) 
FROM staging.shifts
WHERE DATE("startTime") < DATE("endTime");
```

## Important Notes

1. **Schema Isolation**: Staging and production are completely isolated. Editing staging will NOT affect production.

2. **Indexes**: All indexes from production are copied to staging automatically.

3. **Constraints**: Foreign keys, unique constraints, and check constraints are preserved.

4. **Data Safety**: The verification script includes a test that proves isolation by inserting into staging and confirming production is unchanged.

## Troubleshooting

### Error: "schema staging does not exist"

Run the setup script again:
```bash
npm run staging:setup
```

### Error: "relation already exists"

The staging tables already exist. To reset:
```sql
DROP SCHEMA staging CASCADE;
CREATE SCHEMA staging;
```
Then run the setup script again.

### Verification fails

Check that:
1. Both schemas exist: `SELECT schema_name FROM information_schema.schemata WHERE schema_name IN ('public', 'staging');`
2. Tables exist in both: `SELECT tablename FROM pg_tables WHERE schemaname IN ('public', 'staging');`
3. You have proper database permissions

## Next Steps

After setup:
1. ✅ Run verification queries
2. ✅ Test Manager Dashboard features in staging
3. ✅ Verify edits to staging don't affect production
4. ✅ Use staging for testing new features before production deployment

