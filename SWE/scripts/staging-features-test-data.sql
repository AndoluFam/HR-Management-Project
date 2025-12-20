-- Why: Unit test data for staging features
-- This script creates specific test cases to verify each feature works correctly

-- ============================================================================
-- FEATURE A TEST DATA: Smart Status (Availability)
-- ============================================================================

-- Test Case A1: Shift with NULL employeeId (should be OPEN)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::UUID,
  NULL,  -- NULL employee = OPEN
  CURRENT_DATE + INTERVAL '1 day' + INTERVAL '7 hours',  -- Tomorrow 7 AM
  CURRENT_DATE + INTERVAL '1 day' + INTERVAL '15 hours', -- Tomorrow 3 PM
  'day',
  'scheduled',
  NOW(),
  NOW()
);

-- Test Case A2: Shift with assigned employee (should be FILLED)
-- First create a test employee
INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
VALUES (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::UUID,
  'Test Employee Filled',
  'test.filled@staging.test',
  '5551111111',
  'nurse',
  NOW(),
  NOW()
)
ON CONFLICT (email) DO NOTHING;

INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::UUID,
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::UUID,  -- Assigned = FILLED
  CURRENT_DATE + INTERVAL '2 days' + INTERVAL '7 hours',
  CURRENT_DATE + INTERVAL '2 days' + INTERVAL '15 hours',
  'day',
  'scheduled',
  NOW(),
  NOW()
);

-- Test Case A3: Cancelled shift (should be OPEN even if assigned)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'cccccccc-cccc-cccc-cccc-cccccccccccc'::UUID,
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::UUID,  -- Assigned but cancelled
  CURRENT_DATE + INTERVAL '3 days' + INTERVAL '7 hours',
  CURRENT_DATE + INTERVAL '3 days' + INTERVAL '15 hours',
  'day',
  'cancelled',  -- Cancelled = OPEN
  NOW(),
  NOW()
);

-- Test Case A4: Past shift (should be excluded from availability view)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'dddddddd-dddd-dddd-dddd-dddddddddddd'::UUID,
  NULL,
  CURRENT_DATE - INTERVAL '1 day' + INTERVAL '7 hours',  -- Yesterday (should be excluded)
  CURRENT_DATE - INTERVAL '1 day' + INTERVAL '15 hours',
  'day',
  'scheduled',
  NOW(),
  NOW()
);

-- ============================================================================
-- FEATURE B TEST DATA: Workload Counter (Burnout)
-- ============================================================================

-- Test Case B1: Employee with exactly 40 hours in current ISO week (compliant)
INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
VALUES (
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::UUID,
  'Test Employee 40 Hours',
  'test.40hours@staging.test',
  '5552222222',
  'nurse',
  NOW(),
  NOW()
)
ON CONFLICT (email) DO NOTHING;

-- Create 5 shifts of 8 hours each = 40 hours total (all in current ISO week)
DO $$
DECLARE
  week_start DATE;
  emp_id UUID := 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::UUID;
  i INTEGER;
BEGIN
  week_start := DATE_TRUNC('week', CURRENT_DATE)::DATE;
  
  FOR i IN 0..4 LOOP
    INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
    VALUES (
      gen_random_uuid(),
      emp_id,
      week_start + (i * INTERVAL '1 day') + INTERVAL '7 hours',  -- Monday-Friday, 7 AM
      week_start + (i * INTERVAL '1 day') + INTERVAL '15 hours', -- Monday-Friday, 3 PM (8 hours)
      'day',
      'scheduled',
      NOW(),
      NOW()
    );
  END LOOP;
END $$;

-- Test Case B2: Employee with >40 hours in current ISO week (violation)
INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
VALUES (
  'ffffffff-ffff-ffff-ffff-ffffffffffff'::UUID,
  'Test Employee Overtime',
  'test.overtime@staging.test',
  '5553333333',
  'nurse',
  NOW(),
  NOW()
)
ON CONFLICT (email) DO NOTHING;

-- Create 6 shifts of 8 hours each = 48 hours total (violation)
DO $$
DECLARE
  week_start DATE;
  emp_id UUID := 'ffffffff-ffff-ffff-ffff-ffffffffffff'::UUID;
  i INTEGER;
BEGIN
  week_start := DATE_TRUNC('week', CURRENT_DATE)::DATE;
  
  FOR i IN 0..5 LOOP
    INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
    VALUES (
      gen_random_uuid(),
      emp_id,
      week_start + (i * INTERVAL '1 day') + INTERVAL '7 hours',
      week_start + (i * INTERVAL '1 day') + INTERVAL '15 hours',
      'day',
      'scheduled',
      NOW(),
      NOW()
    );
  END LOOP;
END $$;

-- Test Case B3: Employee with shifts in different ISO weeks (should only count current week)
INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
VALUES (
  'gggggggg-gggg-gggg-gggg-gggggggggggg'::UUID,
  'Test Employee Multi Week',
  'test.multweek@staging.test',
  '5554444444',
  'nurse',
  NOW(),
  NOW()
)
ON CONFLICT (email) DO NOTHING;

-- 2 shifts in current week (16 hours)
DO $$
DECLARE
  week_start DATE;
  emp_id UUID := 'gggggggg-gggg-gggg-gggg-gggggggggggg'::UUID;
BEGIN
  week_start := DATE_TRUNC('week', CURRENT_DATE)::DATE;
  
  -- Current week
  INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
  VALUES 
    (gen_random_uuid(), emp_id, week_start + INTERVAL '7 hours', week_start + INTERVAL '15 hours', 'day', 'scheduled', NOW(), NOW()),
    (gen_random_uuid(), emp_id, week_start + INTERVAL '1 day' + INTERVAL '7 hours', week_start + INTERVAL '1 day' + INTERVAL '15 hours', 'day', 'scheduled', NOW(), NOW());
  
  -- Next week (should NOT be counted)
  INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
  VALUES 
    (gen_random_uuid(), emp_id, week_start + INTERVAL '7 days' + INTERVAL '7 hours', week_start + INTERVAL '7 days' + INTERVAL '15 hours', 'day', 'scheduled', NOW(), NOW());
END $$;

-- ============================================================================
-- FEATURE C TEST DATA: Compliance Engine (Risk)
-- ============================================================================

-- Test Case C1: Clopening violation - Shift ends Day 1 at 23:00, next starts Day 2 at 06:00 (7 hours rest)
-- Math Proof: Day 2 06:00 - Day 1 23:00 = 7 hours < 10 hours = VIOLATION
INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
VALUES (
  'hhhhhhhh-hhhh-hhhh-hhhh-hhhhhhhhhhhh'::UUID,
  'Test Employee Clopening',
  'test.clopening@staging.test',
  '5555555555',
  'nurse',
  NOW(),
  NOW()
)
ON CONFLICT (email) DO NOTHING;

-- Shift A: Ends Day 1 at 23:00 (11 PM)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'iiiiiiii-iiii-iiii-iiii-iiiiiiiiiiii'::UUID,
  'hhhhhhhh-hhhh-hhhh-hhhh-hhhhhhhhhhhh'::UUID,
  CURRENT_DATE + INTERVAL '1 day' + INTERVAL '15 hours',  -- Day 1, 3 PM
  CURRENT_DATE + INTERVAL '1 day' + INTERVAL '23 hours',  -- Day 1, 11 PM
  'evening',
  'scheduled',
  NOW(),
  NOW()
);

-- Shift B: Starts Day 2 at 06:00 (6 AM) - Only 7 hours rest!
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'jjjjjjjj-jjjj-jjjj-jjjj-jjjjjjjjjjjj'::UUID,
  'hhhhhhhh-hhhh-hhhh-hhhh-hhhhhhhhhhhh'::UUID,
  CURRENT_DATE + INTERVAL '2 days' + INTERVAL '6 hours',  -- Day 2, 6 AM
  CURRENT_DATE + INTERVAL '2 days' + INTERVAL '14 hours', -- Day 2, 2 PM
  'day',
  'scheduled',
  NOW(),
  NOW()
);

-- Test Case C2: Compliant rest time - 12 hours between shifts
INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
VALUES (
  'kkkkkkkk-kkkk-kkkk-kkkk-kkkkkkkkkkkk'::UUID,
  'Test Employee Compliant Rest',
  'test.compliant@staging.test',
  '5556666666',
  'nurse',
  NOW(),
  NOW()
)
ON CONFLICT (email) DO NOTHING;

-- Shift A: Ends at 20:00 (8 PM)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'llllllll-llll-llll-llll-llllllllllll'::UUID,
  'kkkkkkkk-kkkk-kkkk-kkkk-kkkkkkkkkkkk'::UUID,
  CURRENT_DATE + INTERVAL '3 days' + INTERVAL '12 hours',  -- Day 3, 12 PM
  CURRENT_DATE + INTERVAL '3 days' + INTERVAL '20 hours',  -- Day 3, 8 PM
  'day',
  'scheduled',
  NOW(),
  NOW()
);

-- Shift B: Starts next day at 08:00 (8 AM) - 12 hours rest (compliant)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'mmmmmmmm-mmmm-mmmm-mmmm-mmmmmmmmmmmm'::UUID,
  'kkkkkkkk-kkkk-kkkk-kkkk-kkkkkkkkkkkk'::UUID,
  CURRENT_DATE + INTERVAL '4 days' + INTERVAL '8 hours',  -- Day 4, 8 AM
  CURRENT_DATE + INTERVAL '4 days' + INTERVAL '16 hours', -- Day 4, 4 PM
  'day',
  'scheduled',
  NOW(),
  NOW()
);

-- Test Case C3: Edge case - Exactly 10 hours rest (should be compliant)
INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
VALUES (
  'nnnnnnnn-nnnn-nnnn-nnnn-nnnnnnnnnnnn'::UUID,
  'Test Employee 10 Hours',
  'test.10hours@staging.test',
  '5557777777',
  'nurse',
  NOW(),
  NOW()
)
ON CONFLICT (email) DO NOTHING;

-- Shift A: Ends at 22:00 (10 PM)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'oooooooo-oooo-oooo-oooo-oooooooooooo'::UUID,
  'nnnnnnnn-nnnn-nnnn-nnnn-nnnnnnnnnnnn'::UUID,
  CURRENT_DATE + INTERVAL '5 days' + INTERVAL '14 hours',  -- Day 5, 2 PM
  CURRENT_DATE + INTERVAL '5 days' + INTERVAL '22 hours',  -- Day 5, 10 PM
  'evening',
  'scheduled',
  NOW(),
  NOW()
);

-- Shift B: Starts next day at 08:00 (8 AM) - Exactly 10 hours rest (compliant)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'pppppppp-pppp-pppp-pppp-pppppppppppp'::UUID,
  'nnnnnnnn-nnnn-nnnn-nnnn-nnnnnnnnnnnn'::UUID,
  CURRENT_DATE + INTERVAL '6 days' + INTERVAL '8 hours',  -- Day 6, 8 AM
  CURRENT_DATE + INTERVAL '6 days' + INTERVAL '16 hours', -- Day 6, 4 PM
  'day',
  'scheduled',
  NOW(),
  NOW()
);

-- Test Case C4: Multiple consecutive shifts with violations
INSERT INTO staging.employees (id, name, email, phone, role, "createdAt", "updatedAt")
VALUES (
  'qqqqqqqq-qqqq-qqqq-qqqq-qqqqqqqqqqqq'::UUID,
  'Test Employee Multiple Violations',
  'test.multiple@staging.test',
  '5558888888',
  'nurse',
  NOW(),
  NOW()
)
ON CONFLICT (email) DO NOTHING;

-- Create 3 shifts with short rest times
-- Shift 1: Ends at 23:00
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'rrrrrrrr-rrrr-rrrr-rrrr-rrrrrrrrrrrr'::UUID,
  'qqqqqqqq-qqqq-qqqq-qqqq-qqqqqqqqqqqq'::UUID,
  CURRENT_DATE + INTERVAL '7 days' + INTERVAL '15 hours',  -- Day 7, 3 PM
  CURRENT_DATE + INTERVAL '7 days' + INTERVAL '23 hours',  -- Day 7, 11 PM
  'evening',
  'scheduled',
  NOW(),
  NOW()
);

-- Shift 2: Starts at 05:00 (6 hours rest - VIOLATION)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'ssssssss-ssss-ssss-ssss-ssssssssssss'::UUID,
  'qqqqqqqq-qqqq-qqqq-qqqq-qqqqqqqqqqqq'::UUID,
  CURRENT_DATE + INTERVAL '8 days' + INTERVAL '5 hours',  -- Day 8, 5 AM
  CURRENT_DATE + INTERVAL '8 days' + INTERVAL '13 hours', -- Day 8, 1 PM
  'day',
  'scheduled',
  NOW(),
  NOW()
);

-- Shift 3: Starts at 14:00 (1 hour rest - VIOLATION)
INSERT INTO staging.shifts (id, "employeeId", "startTime", "endTime", "shiftType", status, "createdAt", "updatedAt")
VALUES (
  'tttttttt-tttt-tttt-tttt-tttttttttttt'::UUID,
  'qqqqqqqq-qqqq-qqqq-qqqq-qqqqqqqqqqqq'::UUID,
  CURRENT_DATE + INTERVAL '8 days' + INTERVAL '14 hours',  -- Day 8, 2 PM
  CURRENT_DATE + INTERVAL '8 days' + INTERVAL '22 hours', -- Day 8, 10 PM
  'day',
  'scheduled',
  NOW(),
  NOW()
);

