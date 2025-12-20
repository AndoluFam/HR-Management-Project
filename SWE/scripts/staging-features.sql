-- Why: Core logic features for STAGING environment
-- Feature A: Smart Status (Availability)
-- Feature B: Workload Counter (Burnout)
-- Feature C: Compliance Engine (Risk)

-- ============================================================================
-- FEATURE A: Smart Status (Availability)
-- ============================================================================
-- Logic: If Assigned_User is NULL or 'Inactive', return 'OPEN'. Else 'FILLED'.
-- Constraint: Ignore shifts where Date < Today

CREATE OR REPLACE VIEW staging.shift_availability AS
SELECT 
  s.id as shift_id,
  s."startTime",
  s."endTime",
  s."shiftType",
  s.status as shift_status,
  s."employeeId" as assigned_user_id,
  e.name as assigned_user_name,
  e.role as assigned_user_role,
  CASE 
    WHEN s."employeeId" IS NULL THEN 'OPEN'
    WHEN e.id IS NULL THEN 'OPEN'  -- Employee was deleted but shift still references them
    WHEN s.status = 'cancelled' THEN 'OPEN'  -- Cancelled shifts are available
    ELSE 'FILLED'
  END as availability_status,
  DATE(s."startTime") as shift_date
FROM staging.shifts s
LEFT JOIN staging.employees e ON s."employeeId" = e.id
WHERE DATE(s."startTime") >= CURRENT_DATE  -- Only future shifts
ORDER BY s."startTime" ASC;

-- Helper function to get availability status for a specific shift
CREATE OR REPLACE FUNCTION staging.get_shift_availability(shift_id_param UUID)
RETURNS TEXT AS $$
DECLARE
  result TEXT;
BEGIN
  SELECT availability_status INTO result
  FROM staging.shift_availability
  WHERE shift_id = shift_id_param;
  
  RETURN COALESCE(result, 'OPEN');
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- FEATURE B: Workload Counter (Burnout)
-- ============================================================================
-- Logic: Calculate total hours assigned to an employee for the current ISO week
-- Constraint: Use Window Function that resets every Monday (ISO week)

CREATE OR REPLACE VIEW staging.employee_weekly_workload AS
WITH shift_hours AS (
  SELECT 
    s."employeeId",
    e.name as employee_name,
    e.role,
    s.id as shift_id,
    s."startTime",
    s."endTime",
    -- Calculate hours for each shift (handles midnight crossing)
    EXTRACT(EPOCH FROM (s."endTime" - s."startTime")) / 3600.0 as shift_hours,
    -- Get ISO week (Monday = start of week)
    DATE_TRUNC('week', s."startTime") as week_start,
    -- ISO week number and year
    TO_CHAR(s."startTime", 'IYYY-IW') as iso_week
  FROM staging.shifts s
  INNER JOIN staging.employees e ON s."employeeId" = e.id
  WHERE s.status = 'scheduled'  -- Only count scheduled shifts
    AND DATE(s."startTime") >= DATE_TRUNC('week', CURRENT_DATE)  -- Current ISO week onwards
)
SELECT 
  "employeeId",
  employee_name,
  role,
  week_start,
  iso_week,
  COUNT(*) as shift_count,
  ROUND(SUM(shift_hours)::numeric, 2) as total_hours,
  -- Window function: running total for the week
  ROUND(SUM(shift_hours) OVER (
    PARTITION BY "employeeId", week_start 
    ORDER BY "startTime"
  )::numeric, 2) as cumulative_hours
FROM shift_hours
GROUP BY "employeeId", employee_name, role, week_start, iso_week, "startTime"
ORDER BY "employeeId", week_start, "startTime";

-- Function to get current week workload for an employee
CREATE OR REPLACE FUNCTION staging.get_employee_weekly_hours(employee_id_param UUID)
RETURNS NUMERIC AS $$
DECLARE
  current_week_start DATE;
  total_hours NUMERIC;
BEGIN
  -- Get start of current ISO week (Monday)
  current_week_start := DATE_TRUNC('week', CURRENT_DATE)::DATE;
  
  SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (s."endTime" - s."startTime")) / 3600.0), 0)
  INTO total_hours
  FROM staging.shifts s
  WHERE s."employeeId" = employee_id_param
    AND s.status = 'scheduled'
    AND DATE_TRUNC('week', s."startTime")::DATE = current_week_start;
  
  RETURN ROUND(total_hours, 2);
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- FEATURE C: Compliance Engine (Risk)
-- ============================================================================
-- Logic: Flag if Weekly_Hours > 40 OR if Rest_Time_Between_Shifts < 10 hours
-- Constraint: Handle "Clopening" math where Shift A ends Day 1 (23:00) and Shift B starts Day 2 (06:00)

-- Math Proof for Clopening:
-- Shift A ends: Day 1 at 23:00 (11:00 PM)
-- Shift B starts: Day 2 at 06:00 (6:00 AM)
-- Rest Time = (Day 2 06:00) - (Day 1 23:00) = 7 hours
-- This is < 10 hours, so it's a violation

CREATE OR REPLACE VIEW staging.compliance_risks AS
WITH weekly_hours AS (
  -- Calculate weekly hours per employee (current ISO week)
  SELECT 
    s."employeeId",
    DATE_TRUNC('week', s."startTime") as week_start,
    SUM(EXTRACT(EPOCH FROM (s."endTime" - s."startTime")) / 3600.0) as weekly_hours
  FROM staging.shifts s
  WHERE s.status = 'scheduled'
    AND DATE_TRUNC('week', s."startTime") >= DATE_TRUNC('week', CURRENT_DATE)
  GROUP BY s."employeeId", DATE_TRUNC('week', s."startTime")
),
consecutive_shifts AS (
  -- Find consecutive shifts for each employee and calculate rest time
  SELECT 
    s1."employeeId",
    s1.id as shift_a_id,
    s1."endTime" as shift_a_end,
    s2.id as shift_b_id,
    s2."startTime" as shift_b_start,
    -- Calculate rest time in hours (handles day crossing)
    EXTRACT(EPOCH FROM (s2."startTime" - s1."endTime")) / 3600.0 as rest_hours,
    -- Math proof: This handles clopening correctly
    -- Example: Day 1 23:00 to Day 2 06:00 = 7 hours
    -- PostgreSQL's timestamp subtraction handles day boundaries automatically
    s1."endTime" as previous_shift_end,
    s2."startTime" as next_shift_start
  FROM staging.shifts s1
  INNER JOIN staging.shifts s2 
    ON s1."employeeId" = s2."employeeId"
    AND s2."startTime" > s1."endTime"  -- Next shift starts after this one ends
    AND s2.status = 'scheduled'
    AND s1.status = 'scheduled'
  WHERE s1.status = 'scheduled'
    AND DATE(s1."startTime") >= CURRENT_DATE  -- Only future shifts
  -- Get the next consecutive shift (minimum time gap)
  AND NOT EXISTS (
    SELECT 1 
    FROM staging.shifts s3
    WHERE s3."employeeId" = s1."employeeId"
      AND s3."startTime" > s1."endTime"
      AND s3."startTime" < s2."startTime"
      AND s3.status = 'scheduled'
  )
)
SELECT 
  e.id as employee_id,
  e.name as employee_name,
  e.role,
  -- Weekly hours violation
  CASE 
    WHEN wh.weekly_hours > 40 THEN TRUE
    ELSE FALSE
  END as weekly_hours_violation,
  COALESCE(wh.weekly_hours, 0) as current_weekly_hours,
  -- Rest time violation
  CASE 
    WHEN EXISTS (
      SELECT 1 
      FROM consecutive_shifts cs
      WHERE cs."employeeId" = e.id
        AND cs.rest_hours < 10
    ) THEN TRUE
    ELSE FALSE
  END as rest_time_violation,
  -- Get minimum rest time for this employee
  (
    SELECT MIN(cs.rest_hours)
    FROM consecutive_shifts cs
    WHERE cs."employeeId" = e.id
  ) as min_rest_hours,
  -- Overall compliance status
  CASE 
    WHEN wh.weekly_hours > 40 THEN 'VIOLATION: Weekly hours > 40'
    WHEN EXISTS (
      SELECT 1 
      FROM consecutive_shifts cs
      WHERE cs."employeeId" = e.id
        AND cs.rest_hours < 10
    ) THEN 'VIOLATION: Rest time < 10 hours'
    ELSE 'COMPLIANT'
  END as compliance_status,
  -- Details for rest time violations
  (
    SELECT json_agg(
      json_build_object(
        'shift_a_end', cs.shift_a_end,
        'shift_b_start', cs.shift_b_start,
        'rest_hours', ROUND(cs.rest_hours::numeric, 2)
      )
    )
    FROM consecutive_shifts cs
    WHERE cs."employeeId" = e.id
      AND cs.rest_hours < 10
  ) as rest_time_violations
FROM staging.employees e
LEFT JOIN weekly_hours wh 
  ON e.id = wh."employeeId"
  AND wh.week_start = DATE_TRUNC('week', CURRENT_DATE)
WHERE EXISTS (
  SELECT 1 
  FROM staging.shifts s
  WHERE s."employeeId" = e.id
    AND DATE(s."startTime") >= CURRENT_DATE
)
ORDER BY 
  CASE 
    WHEN wh.weekly_hours > 40 THEN 1
    WHEN EXISTS (
      SELECT 1 
      FROM consecutive_shifts cs
      WHERE cs."employeeId" = e.id
        AND cs.rest_hours < 10
    ) THEN 2
    ELSE 3
  END,
  e.name;

-- Function to check compliance for a specific employee
CREATE OR REPLACE FUNCTION staging.check_employee_compliance(employee_id_param UUID)
RETURNS TABLE(
  employee_id UUID,
  employee_name TEXT,
  weekly_hours_violation BOOLEAN,
  current_weekly_hours NUMERIC,
  rest_time_violation BOOLEAN,
  min_rest_hours NUMERIC,
  compliance_status TEXT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    cr.employee_id,
    cr.employee_name,
    cr.weekly_hours_violation,
    cr.current_weekly_hours,
    cr.rest_time_violation,
    cr.min_rest_hours,
    cr.compliance_status
  FROM staging.compliance_risks cr
  WHERE cr.employee_id = employee_id_param;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- COMBINED DASHBOARD VIEW
-- ============================================================================
-- All three features combined for easy querying

CREATE OR REPLACE VIEW staging.shift_dashboard AS
SELECT 
  s.id as shift_id,
  s."startTime",
  s."endTime",
  s."shiftType",
  s.status as shift_status,
  -- Feature A: Availability
  sa.availability_status,
  -- Feature B: Employee workload (if assigned)
  CASE 
    WHEN s."employeeId" IS NOT NULL THEN 
      staging.get_employee_weekly_hours(s."employeeId")
    ELSE NULL
  END as employee_weekly_hours,
  -- Feature C: Compliance (if assigned)
  CASE 
    WHEN s."employeeId" IS NOT NULL THEN 
      (SELECT compliance_status FROM staging.compliance_risks WHERE employee_id = s."employeeId" LIMIT 1)
    ELSE NULL
  END as employee_compliance_status,
  e.id as employee_id,
  e.name as employee_name,
  e.role as employee_role
FROM staging.shifts s
LEFT JOIN staging.employees e ON s."employeeId" = e.id
LEFT JOIN staging.shift_availability sa ON s.id = sa.shift_id
WHERE DATE(s."startTime") >= CURRENT_DATE
ORDER BY s."startTime" ASC;

