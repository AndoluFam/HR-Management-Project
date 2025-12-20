-- Why: Verification queries to ensure staging schema is isolated from production
-- Run these queries to verify that staging and production are separate

-- 1. Verify staging schema exists
SELECT schema_name 
FROM information_schema.schemata 
WHERE schema_name = 'staging';

-- 2. Compare table counts between production and staging
SELECT 
  'Production' as environment,
  COUNT(*) as table_count
FROM information_schema.tables 
WHERE table_schema = 'public'
UNION ALL
SELECT 
  'Staging' as environment,
  COUNT(*) as table_count
FROM information_schema.tables 
WHERE table_schema = 'staging';

-- 3. Verify table structures are identical
SELECT 
  t.table_name,
  COUNT(DISTINCT c.column_name) as column_count
FROM information_schema.tables t
LEFT JOIN information_schema.columns c 
  ON t.table_schema = c.table_schema 
  AND t.table_name = c.table_name
WHERE t.table_schema IN ('public', 'staging')
  AND t.table_type = 'BASE TABLE'
GROUP BY t.table_schema, t.table_name
ORDER BY t.table_schema, t.table_name;

-- 4. Verify data isolation: Count records in each schema
SELECT 
  'Production Employees' as metric,
  COUNT(*) as count
FROM public.employees
UNION ALL
SELECT 
  'Staging Employees' as metric,
  COUNT(*) as count
FROM staging.employees
UNION ALL
SELECT 
  'Production Shifts' as metric,
  COUNT(*) as count
FROM public.shifts
UNION ALL
SELECT 
  'Staging Shifts' as metric,
  COUNT(*) as count
FROM staging.shifts;

-- 5. Verify editing staging doesn't affect production
-- Run this AFTER making changes in staging
SELECT 
  'Production Employee Count (should be unchanged)' as check,
  COUNT(*) as count
FROM public.employees;

-- 6. Check for edge cases in staging data
SELECT 
  'Employee with 0 shifts' as edge_case,
  COUNT(*) as count
FROM staging.employees e
LEFT JOIN staging.shifts s ON e.id = s."employeeId"
WHERE s.id IS NULL

UNION ALL

SELECT 
  'Employee with >60 hours' as edge_case,
  COUNT(DISTINCT e.id) as count
FROM staging.employees e
JOIN staging.shifts s ON e.id = s."employeeId"
WHERE s.status = 'scheduled'
GROUP BY e.id
HAVING SUM(EXTRACT(EPOCH FROM (s."endTime" - s."startTime")) / 3600) > 60

UNION ALL

SELECT 
  'Shifts crossing midnight' as edge_case,
  COUNT(*) as count
FROM staging.shifts
WHERE DATE("startTime") < DATE("endTime");

-- 7. Verify indexes exist in both schemas
SELECT 
  schemaname,
  tablename,
  indexname
FROM pg_indexes
WHERE schemaname IN ('public', 'staging')
ORDER BY schemaname, tablename, indexname;

-- 8. Test isolation: Try to insert into staging (should work)
-- Then verify production is unchanged
BEGIN;
  INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
  VALUES (
    gen_random_uuid(),
    'Test Isolation Employee',
    'isolation.test@staging.test',
    '9999999999',
    'nurse',
    NOW(),
    NOW()
  );
  
  -- Verify it's in staging
  SELECT COUNT(*) as staging_count FROM staging.employees WHERE email = 'isolation.test@staging.test';
  
  -- Verify it's NOT in production
  SELECT COUNT(*) as production_count FROM public.employees WHERE email = 'isolation.test@staging.test';
  
ROLLBACK; -- Rollback the test insert

