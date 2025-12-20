Here is the markdown content for the onboarding doc. Save it as `ONBOARDING.md` in the project root:

```markdown
# SWE App: Shift Swap System — Onboarding Doc

## TL;DR
SMS-driven shift swap system using Next.js, tRPC, Prisma, and a state machine. Employees text "SWAP" → get magic link → select shift → peer accepts → manager approves.

---

## Architecture Overview

```
┌─────────────┐     ┌──────────────┐     ┌─────────────┐
│   Twilio    │────▶│  Next.js API │────▶│  PostgreSQL │
│   (SMS)     │     │  (tRPC)      │     │   (Prisma)  │
└─────────────┘     └──────────────┘     └─────────────┘
                           │
                           ▼
                    ┌──────────────┐
                    │  State       │
                    │  Machine     │
                    └──────────────┘
```

**Stack:**
- **Frontend:** Next.js 14 (App Router), React, Tailwind CSS
- **Backend:** tRPC (type-safe APIs), Next.js API Routes
- **Database:** PostgreSQL (via Prisma ORM)
- **State Management:** Custom state machine (`SwapStateMachine`)
- **Auth:** JWT magic links (no login required)
- **SMS:** Twilio webhooks

---

## User Flows

### Flow 1: Employee Initiates Swap (Happy Path)

```
1. Employee texts "SWAP" to Twilio number
   ↓
2. Webhook: /api/webhooks/twilio
   - Validates X-Twilio-Signature
   - Looks up employee by phone
   - Generates JWT token
   - Replies with magic link SMS
   ↓
3. Employee clicks link → /swap?token=...
   ↓
4. Server verifies token, renders SwapClient
   ↓
5. SwapClient fetches employee's future shifts (tRPC: shift.getMyShifts)
   ↓
6. Employee clicks "Select" on a shift
   ↓
7. tRPC mutation: shift.createSwapRequest
   - SwapService.createRequest()
   - State: Idle → SwapRequested
   - Persists to DB + AuditLog
   ↓
8. [TODO: Peer accepts via SMS "YES"]
   - State: SwapRequested → SwapWitnessPending → ManagerApprovalPending
   ↓
9. [TODO: Manager approves]
   - State: ManagerApprovalPending → Approved
```

### Flow 2: State Machine States

```
Idle → SwapRequested → SwapWitnessPending → ManagerApprovalPending → Approved
                                                      ↓
                                                   Denied
```

**See:** `src/lib/swap/state-diagram.md` for full state diagram

---

## Key Files & Responsibilities

### Core Business Logic
- **`src/lib/swap/swap-service.ts`** - Main orchestrator (createRequest, witnessAccept, managerApprove)
- **`src/lib/swap/state-machine.ts`** - State transition logic
- **`src/lib/swap/types.ts`** - TypeScript types (SwapState, SwapEvent, SwapContext)

### API Layer
- **`src/server/trpc/routers/shift.ts`** - tRPC procedures (getMyShifts, createSwapRequest)
- **`src/app/api/webhooks/twilio/route.ts`** - Twilio SMS webhook handler
- **`src/app/api/trpc/[trpc]/route.ts`** - tRPC HTTP endpoint

### Frontend
- **`src/app/swap/page.tsx`** - Magic link page (server component, verifies JWT)
- **`src/app/swap/_components/SwapClient.tsx`** - Client component (fetches shifts, handles selection)
- **`src/utils/tokens.ts`** - JWT generation/verification for magic links

### Database
- **`prisma/schema.prisma`** - Schema (Employee, Shift, SwapRequest, AuditLog, IdempotencyKey)
- **`prisma/seed.ts`** - Test data generator (2-week schedule)

---

## Database Schema (Quick Reference)

```prisma
Employee
  - id, name, email, phone (normalized), role
  - Relations: shifts, swapRequests (as requester/receiver)

Shift
  - id, employeeId, startTime, endTime, shiftType, status
  - Unique: (employeeId, startTime) - prevents double-booking

SwapRequest
  - id, requesterShiftId, receiverShiftId, requesterId, receiverId
  - state (string), context (JSON)
  - Unique: (requesterShiftId, receiverShiftId) - prevents duplicate swaps

AuditLog
  - entityType, entityId, action, oldState, newState, userId, metadata

IdempotencyKey
  - key, lockedAt, expiresAt, payload
```

---

## State Machine Events

| Event | From State | To State | Trigger |
|-------|-----------|----------|---------|
| `SWAP_REQUESTED` | Idle | SwapRequested | Employee creates request |
| `WITNESS_REQUIRED` | SwapRequested | SwapWitnessPending | System requires peer confirmation |
| `SMS_RECEIVED` | SwapWitnessPending | SwapWitnessPending | Peer texts verification code |
| `WITNESS_CONFIRMED` | SwapWitnessPending | ManagerApprovalPending / Denied | Peer accepts/rejects |
| `MANAGER_APPROVED` | ManagerApprovalPending | Approved | Manager approves |
| `MANAGER_DENIED` | ManagerApprovalPending | Denied | Manager denies |
| `CANCEL` | Any | Denied | User/system cancels |

---

## API Endpoints

### tRPC Procedures (`/api/trpc`)
- `shift.getAll` - Get all shifts
- `shift.getMyShifts` - Get employee's future shifts
- `shift.createSwapRequest` - Create swap request (mutation)

### REST Endpoints
- `POST /api/webhooks/twilio` - Twilio SMS webhook
  - Body: `SWAP` → generates magic link
  - Body: `YES`/`CONFIRM` → processes acceptance (TODO)

---

## Development Workflow

### Setup
```bash
# 1. Start Docker (Postgres + Redis)
npm run docker:up

# 2. Generate Prisma client
npm run db:generate

# 3. Seed database
npm run db:seed

# 4. Start dev server (port 3002)
npm run dev
```

### Testing
```bash
# Generate magic link token
npx tsx test-token.ts

# Run Jest tests
npm test
```

### Key Commands
- `npm run dev` - Start Next.js (port 3002)
- `npm run db:studio` - Open Prisma Studio (DB GUI)
- `npm run db:push` - Push schema changes (dev)
- `npm run db:migrate` - Create migration (prod)

---

## Current Implementation Status

✅ **Done:**
- State machine (class-based)
- Database schema + migrations
- Magic link generation (JWT)
- Twilio webhook (SWAP command)
- Swap page UI (view shifts)
- tRPC setup (type-safe APIs)
- Audit logging

🚧 **TODO:**
- Peer acceptance flow (SMS "YES" → witnessAccept)
- Manager approval UI/API
- Shift selection UI (currently shows placeholder)
- Notifications (SMS/email)
- Error handling improvements

---

## Common Patterns

### State Machine Usage
```typescript
const stateMachine = new SwapStateMachine();
const newState = stateMachine.transition({
  type: "SWAP_REQUESTED",
  swapId: "swap-123",
  requesterId: "emp-456"
});
// newState.state === "SwapRequested"
```

### tRPC Query (Client)
```typescript
const { data, isLoading, error } = trpc.shift.getMyShifts.useQuery({ 
  employeeId: "emp-123" 
});
```

### tRPC Mutation (Client)
```typescript
const mutation = trpc.shift.createSwapRequest.useMutation({
  onSuccess: () => console.log("Success!"),
  onError: (err) => console.error(err)
});
mutation.mutate({ requesterShiftId: "...", receiverShiftId: "...", requesterId: "..." });
```

---

## Debugging Tips

1. **Check browser console** (F12) for tRPC errors
2. **Check server logs** for Prisma queries
3. **Use Prisma Studio:** `npm run db:studio`
4. **State machine errors** throw with clear messages
5. **JWT tokens expire in 1h** (check `src/utils/tokens.ts`)

---

## Next Steps for New Engineer

1. Read this doc (15 min)
2. Run `npm run dev` + `npx tsx test-token.ts` (5 min)
3. Open magic link, inspect network tab (5 min)
4. Read `src/lib/swap/swap-service.ts` (10 min)
5. **Add a feature:** "List all pending swap requests" (30 min)

---

## Questions?

- **State machine logic** → `src/lib/swap/state-machine.ts`
- **Database queries** → `src/server/trpc/routers/shift.ts`
- **Frontend components** → `src/app/swap/`
- **Twilio integration** → `src/app/api/webhooks/twilio/route.ts`

---

**Last Updated:** 2025-01-18
```

Save this as `ONBOARDING.md` in your project root. It should help new engineers get up to speed quickly.

If you want me to create the file directly, switch to agent mode and I can create it for you.