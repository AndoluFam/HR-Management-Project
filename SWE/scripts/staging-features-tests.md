# Unit Test Requirements for Staging Features

This document outlines the exact test data needed to verify each feature works correctly.

## Feature A: Smart Status (Availability)

### Test Case A1: NULL Employee (OPEN)
**Data Required:**
- Shift with `employeeId = NULL`
- Shift date: Tomorrow
- Expected Result: `availability_status = 'OPEN'`

**SQL Verification:**
```sql
SELECT shift_id, availability_status 
FROM staging.shift_availability 
WHERE shift_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::UUID;
-- Expected: 'OPEN'
```

### Test Case A2: Assigned Employee (FILLED)
**Data Required:**
- Shift with assigned employee (employeeId is NOT NULL)
- Shift date: Day after tomorrow
- Expected Result: `availability_status = 'FILLED'`

**SQL Verification:**
```sql
SELECT shift_id, availability_status, assigned_user_name
FROM staging.shift_availability 
WHERE shift_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::UUID;
-- Expected: 'FILLED'
```

### Test Case A3: Cancelled Shift (OPEN)
**Data Required:**
- Shift with assigned employee BUT status = 'cancelled'
- Shift date: 3 days from now
- Expected Result: `availability_status = 'OPEN'` (even though assigned)

**SQL Verification:**
```sql
SELECT shift_id, availability_status, shift_status
FROM staging.shift_availability 
WHERE shift_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'::UUID;
-- Expected: 'OPEN'
```

### Test Case A4: Past Shift (Excluded)
**Data Required:**
- Shift with date = Yesterday
- Expected Result: Should NOT appear in `shift_availability` view

**SQL Verification:**
```sql
SELECT COUNT(*) 
FROM staging.shift_availability 
WHERE shift_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'::UUID;
-- Expected: 0 (not in view)
```

---

## Feature B: Workload Counter (Burnout)

### Test Case B1: Exactly 40 Hours (Compliant)
**Data Required:**
- Employee with 5 shifts of 8 hours each = 40 hours total
- All shifts in current ISO week (Monday-Friday)
- Expected Result: `total_hours = 40.00`, no violation

**SQL Verification:**
```sql
SELECT employee_name, total_hours, iso_week
FROM staging.employee_weekly_workload
WHERE employee_id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::UUID
  AND iso_week = TO_CHAR(CURRENT_DATE, 'IYYY-IW');
-- Expected: total_hours = 40.00
```

### Test Case B2: >40 Hours (Violation)
**Data Required:**
- Employee with 6 shifts of 8 hours each = 48 hours total
- All shifts in current ISO week
- Expected Result: `total_hours = 48.00`, should trigger compliance violation

**SQL Verification:**
```sql
SELECT employee_name, total_hours
FROM staging.employee_weekly_workload
WHERE employee_id = 'ffffffff-ffff-ffff-ffff-ffffffffffff'::UUID
  AND iso_week = TO_CHAR(CURRENT_DATE, 'IYYY-IW');
-- Expected: total_hours = 48.00

-- Check compliance
SELECT compliance_status, current_weekly_hours
FROM staging.compliance_risks
WHERE employee_id = 'ffffffff-ffff-ffff-ffff-ffffffffffff'::UUID;
-- Expected: 'VIOLATION: Weekly hours > 40', current_weekly_hours = 48.00
```

### Test Case B3: Multi-Week (Only Count Current Week)
**Data Required:**
- Employee with 2 shifts in current ISO week (16 hours)
- Employee with 1 shift in next ISO week (8 hours)
- Expected Result: `total_hours = 16.00` (only current week counted)

**SQL Verification:**
```sql
SELECT employee_name, iso_week, total_hours
FROM staging.employee_weekly_workload
WHERE employee_id = 'gggggggg-gggg-gggg-gggg-gggggggggggg'::UUID
ORDER BY iso_week;
-- Expected: 
-- Current week: 16.00 hours
-- Next week: 8.00 hours (separate row)
```

---

## Feature C: Compliance Engine (Risk)

### Test Case C1: Clopening Violation (7 Hours Rest)
**Data Required:**
- Shift A: Ends Day 1 at 23:00 (11 PM)
- Shift B: Starts Day 2 at 06:00 (6 AM)
- **Math Proof:**
  - Rest Time = Day 2 06:00 - Day 1 23:00
  - = (Day 1 24:00 + 6 hours) - (Day 1 23:00)
  - = 6 hours + (24:00 - 23:00)
  - = 6 hours + 1 hour
  - = **7 hours** < 10 hours = **VIOLATION**

**SQL Verification:**
```sql
SELECT 
  employee_name,
  rest_time_violation,
  min_rest_hours,
  compliance_status,
  rest_time_violations
FROM staging.compliance_risks
WHERE employee_id = 'hhhhhhhh-hhhh-hhhh-hhhh-hhhhhhhhhhhh'::UUID;
-- Expected: 
-- rest_time_violation = TRUE
-- min_rest_hours = 7.00
-- compliance_status = 'VIOLATION: Rest time < 10 hours'
-- rest_time_violations shows the clopening details
```

### Test Case C2: Compliant Rest Time (12 Hours)
**Data Required:**
- Shift A: Ends Day 3 at 20:00 (8 PM)
- Shift B: Starts Day 4 at 08:00 (8 AM)
- **Math Proof:**
  - Rest Time = Day 4 08:00 - Day 3 20:00
  - = (Day 3 24:00 + 8 hours) - (Day 3 20:00)
  - = 8 hours + (24:00 - 20:00)
  - = 8 hours + 4 hours
  - = **12 hours** >= 10 hours = **COMPLIANT**

**SQL Verification:**
```sql
SELECT 
  employee_name,
  rest_time_violation,
  min_rest_hours,
  compliance_status
FROM staging.compliance_risks
WHERE employee_id = 'kkkkkkkk-kkkk-kkkk-kkkk-kkkkkkkkkkkk'::UUID;
-- Expected:
-- rest_time_violation = FALSE
-- min_rest_hours = 12.00
-- compliance_status = 'COMPLIANT'
```

### Test Case C3: Edge Case - Exactly 10 Hours (Compliant)
**Data Required:**
- Shift A: Ends Day 5 at 22:00 (10 PM)
- Shift B: Starts Day 6 at 08:00 (8 AM)
- **Math Proof:**
  - Rest Time = Day 6 08:00 - Day 5 22:00
  - = (Day 5 24:00 + 8 hours) - (Day 5 22:00)
  - = 8 hours + (24:00 - 22:00)
  - = 8 hours + 2 hours
  - = **10 hours** >= 10 hours = **COMPLIANT** (boundary case)

**SQL Verification:**
```sql
SELECT 
  employee_name,
  rest_time_violation,
  min_rest_hours,
  compliance_status
FROM staging.compliance_risks
WHERE employee_id = 'nnnnnnnn-nnnn-nnnn-nnnn-nnnnnnnnnnnn'::UUID;
-- Expected:
-- rest_time_violation = FALSE
-- min_rest_hours = 10.00
-- compliance_status = 'COMPLIANT'
```

### Test Case C4: Multiple Consecutive Violations
**Data Required:**
- Shift 1: Ends Day 7 at 23:00 (11 PM)
- Shift 2: Starts Day 8 at 05:00 (5 AM) - 6 hours rest (VIOLATION)
- Shift 3: Starts Day 8 at 14:00 (2 PM) - 1 hour rest (VIOLATION)
- Expected Result: Should show minimum rest time = 1 hour, multiple violations

**SQL Verification:**
```sql
SELECT 
  employee_name,
  rest_time_violation,
  min_rest_hours,
  compliance_status,
  jsonb_array_length(rest_time_violations::jsonb) as violation_count
FROM staging.compliance_risks
WHERE employee_id = 'qqqqqqqq-qqqq-qqqq-qqqq-qqqqqqqqqqqq'::UUID;
-- Expected:
-- rest_time_violation = TRUE
-- min_rest_hours = 1.00 (minimum of all rest times)
-- compliance_status = 'VIOLATION: Rest time < 10 hours'
-- violation_count = 2 (both violations shown)
```

---

## Combined Feature Tests

### Test Case Combined: Employee with All Violations
**Data Required:**
- Employee with >40 hours in current week
- Employee with rest time < 10 hours between consecutive shifts
- Expected Result: Should show both violations

**SQL Verification:**
```sql
SELECT 
  employee_name,
  weekly_hours_violation,
  current_weekly_hours,
  rest_time_violation,
  min_rest_hours,
  compliance_status
FROM staging.compliance_risks
WHERE weekly_hours_violation = TRUE 
  AND rest_time_violation = TRUE;
-- Expected: Shows employees with both types of violations
```

---

## Running All Tests

### Step 1: Load Test Data
```bash
psql $DATABASE_URL -f scripts/staging-features-test-data.sql
```

### Step 2: Run Feature A Tests
```sql
-- Test A1: NULL employee
SELECT 'A1' as test, availability_status as result
FROM staging.shift_availability 
WHERE shift_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::UUID;
-- Expected: 'OPEN'

-- Test A2: Assigned employee
SELECT 'A2' as test, availability_status as result
FROM staging.shift_availability 
WHERE shift_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::UUID;
-- Expected: 'FILLED'

-- Test A3: Cancelled shift
SELECT 'A3' as test, availability_status as result
FROM staging.shift_availability 
WHERE shift_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'::UUID;
-- Expected: 'OPEN'

-- Test A4: Past shift (should not appear)
SELECT 'A4' as test, COUNT(*) as count
FROM staging.shift_availability 
WHERE shift_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'::UUID;
-- Expected: 0
```

### Step 3: Run Feature B Tests
```sql
-- Test B1: 40 hours (compliant)
SELECT 'B1' as test, total_hours as result
FROM staging.employee_weekly_workload
WHERE employee_id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::UUID
  AND iso_week = TO_CHAR(CURRENT_DATE, 'IYYY-IW');
-- Expected: 40.00

-- Test B2: 48 hours (violation)
SELECT 'B2' as test, total_hours as result
FROM staging.employee_weekly_workload
WHERE employee_id = 'ffffffff-ffff-ffff-ffff-ffffffffffff'::UUID
  AND iso_week = TO_CHAR(CURRENT_DATE, 'IYYY-IW');
-- Expected: 48.00

-- Test B3: Multi-week
SELECT 'B3' as test, iso_week, total_hours as result
FROM staging.employee_weekly_workload
WHERE employee_id = 'gggggggg-gggg-gggg-gggg-gggggggggggg'::UUID
ORDER BY iso_week;
-- Expected: Current week = 16.00, Next week = 8.00
```

### Step 4: Run Feature C Tests
```sql
-- Test C1: Clopening (7 hours - violation)
SELECT 'C1' as test, min_rest_hours as result, compliance_status
FROM staging.compliance_risks
WHERE employee_id = 'hhhhhhhh-hhhh-hhhh-hhhh-hhhhhhhhhhhh'::UUID;
-- Expected: min_rest_hours = 7.00, compliance_status = 'VIOLATION: Rest time < 10 hours'

-- Test C2: Compliant (12 hours)
SELECT 'C2' as test, min_rest_hours as result, compliance_status
FROM staging.compliance_risks
WHERE employee_id = 'kkkkkkkk-kkkk-kkkk-kkkk-kkkkkkkkkkkk'::UUID;
-- Expected: min_rest_hours = 12.00, compliance_status = 'COMPLIANT'

-- Test C3: Edge case (10 hours - compliant)
SELECT 'C3' as test, min_rest_hours as result, compliance_status
FROM staging.compliance_risks
WHERE employee_id = 'nnnnnnnn-nnnn-nnnn-nnnn-nnnnnnnnnnnn'::UUID;
-- Expected: min_rest_hours = 10.00, compliance_status = 'COMPLIANT'

-- Test C4: Multiple violations
SELECT 'C4' as test, min_rest_hours as result, 
       jsonb_array_length(rest_time_violations::jsonb) as violation_count
FROM staging.compliance_risks
WHERE employee_id = 'qqqqqqqq-qqqq-qqqq-qqqq-qqqqqqqqqqqq'::UUID;
-- Expected: min_rest_hours = 1.00, violation_count = 2
```

---

## Expected Test Results Summary

| Test | Feature | Expected Result | Status |
|------|---------|----------------|--------|
| A1 | Availability | OPEN (NULL employee) | ✅ |
| A2 | Availability | FILLED (assigned) | ✅ |
| A3 | Availability | OPEN (cancelled) | ✅ |
| A4 | Availability | Excluded (past date) | ✅ |
| B1 | Workload | 40.00 hours (compliant) | ✅ |
| B2 | Workload | 48.00 hours (violation) | ✅ |
| B3 | Workload | 16.00 hours (current week only) | ✅ |
| C1 | Compliance | 7.00 hours rest (violation) | ✅ |
| C2 | Compliance | 12.00 hours rest (compliant) | ✅ |
| C3 | Compliance | 10.00 hours rest (compliant) | ✅ |
| C4 | Compliance | 1.00 hours rest, 2 violations | ✅ |

