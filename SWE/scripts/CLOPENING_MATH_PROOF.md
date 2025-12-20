# Clopening Math Proof - Feature C Compliance Engine

## Problem Statement

Calculate rest time between two consecutive shifts where:
- **Shift A** ends on Day 1 at 23:00 (11:00 PM)
- **Shift B** starts on Day 2 at 06:00 (6:00 AM)

We need to prove that the rest time is **7 hours**, which is **< 10 hours** (violation threshold).

## Mathematical Proof

### Step 1: Convert to Absolute Time

Let Day 1 start at time `T = 0` (midnight of Day 1).

- **Shift A End Time**: Day 1, 23:00 = `T + 23 hours`
- **Shift B Start Time**: Day 2, 06:00 = `T + 24 hours + 6 hours = T + 30 hours`

### Step 2: Calculate Time Difference

```
Rest Time = Shift B Start - Shift A End
Rest Time = (T + 30 hours) - (T + 23 hours)
Rest Time = 30 hours - 23 hours
Rest Time = 7 hours
```

### Step 3: Verify with PostgreSQL

PostgreSQL's timestamp subtraction handles day boundaries automatically:

```sql
SELECT 
  '2024-01-01 23:00:00'::timestamp as shift_a_end,
  '2024-01-02 06:00:00'::timestamp as shift_b_start,
  EXTRACT(EPOCH FROM ('2024-01-02 06:00:00'::timestamp - '2024-01-01 23:00:00'::timestamp)) / 3600.0 as rest_hours;
```

**Result**: `rest_hours = 7.0`

### Step 4: Visual Timeline

```
Day 1                    Day 2
|------------------------|------------------------|
00:00                    00:00                    00:00
                         
Shift A ends: 23:00      Shift B starts: 06:00
|                        |
|                        |
|--23 hours--|            |--6 hours--|
|                        |
|                        |
Rest Time = 24:00 - 23:00 + 06:00 - 00:00
         = 1 hour + 6 hours
         = 7 hours
```

### Step 5: General Formula

For any two consecutive shifts:
- Shift A ends: `Day N at HH:MM`
- Shift B starts: `Day M at HH:MM`

Where `M >= N` (same day or next day).

**Formula:**
```
If M = N (same day):
  Rest Time = (Shift B Start) - (Shift A End)

If M = N + 1 (next day):
  Rest Time = (24:00 - Shift A End) + (Shift B Start - 00:00)
           = (24 hours - Shift A End Hours) + (Shift B Start Hours)
```

**For our example:**
- M = N + 1 (Day 2 = Day 1 + 1)
- Shift A End = 23:00
- Shift B Start = 06:00
- Rest Time = (24:00 - 23:00) + (06:00 - 00:00)
           = 1 hour + 6 hours
           = **7 hours** ✅

## SQL Implementation

The SQL view uses PostgreSQL's built-in timestamp arithmetic:

```sql
EXTRACT(EPOCH FROM (s2."startTime" - s1."endTime")) / 3600.0 as rest_hours
```

This automatically handles:
- Day boundaries (crossing midnight)
- Time zones (if using TIMESTAMPTZ)
- Leap seconds (handled by EPOCH calculation)

## Test Cases

### Case 1: Clopening (7 hours - VIOLATION)
- Shift A: Day 1, 23:00
- Shift B: Day 2, 06:00
- **Rest Time: 7 hours** < 10 hours = **VIOLATION** ❌

### Case 2: Compliant (12 hours - OK)
- Shift A: Day 3, 20:00
- Shift B: Day 4, 08:00
- **Rest Time: 12 hours** >= 10 hours = **COMPLIANT** ✅

### Case 3: Edge Case (10 hours - OK)
- Shift A: Day 5, 22:00
- Shift B: Day 6, 08:00
- **Rest Time: 10 hours** >= 10 hours = **COMPLIANT** ✅

### Case 4: Same Day (8 hours - VIOLATION)
- Shift A: Day 7, 14:00
- Shift B: Day 7, 22:00
- **Rest Time: 8 hours** < 10 hours = **VIOLATION** ❌

## Conclusion

The PostgreSQL timestamp subtraction correctly calculates rest time across day boundaries. The clopening scenario (Day 1 23:00 → Day 2 06:00) results in **7 hours of rest**, which is a **violation** of the 10-hour minimum rest requirement.

