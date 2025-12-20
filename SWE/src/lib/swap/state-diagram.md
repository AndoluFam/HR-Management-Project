# Swap State Machine Diagram

## Mermaid State Diagram

```mermaid
stateDiagram-v2
    [*] --> Idle
    
    Idle --> SwapRequested: SWAP_REQUESTED
    Idle --> Idle: RESET
    
    SwapRequested --> SwapWitnessPending: WITNESS_REQUIRED
    SwapRequested --> Denied: CANCEL
    SwapRequested --> Idle: RESET
    
    SwapWitnessPending --> SwapWitnessPending: SMS_RECEIVED<br/>(self-transition)
    SwapWitnessPending --> ManagerApprovalPending: WITNESS_CONFIRMED<br/>(confirmed=true)<br/>OR<br/>MANAGER_REVIEW_REQUIRED
    SwapWitnessPending --> Denied: WITNESS_CONFIRMED<br/>(confirmed=false)<br/>OR<br/>CANCEL
    SwapWitnessPending --> Idle: RESET
    
    ManagerApprovalPending --> Approved: MANAGER_APPROVED
    ManagerApprovalPending --> Denied: MANAGER_DENIED<br/>OR<br/>CANCEL
    ManagerApprovalPending --> Idle: RESET
    
    Approved --> [*]
    Approved --> Idle: RESET
    
    Denied --> [*]
    Denied --> Idle: RESET
```

## State Descriptions

### Idle
- **Initial state** - No active swap process
- **Transitions:**
  - `SWAP_REQUESTED` → SwapRequested
  - `RESET` → Idle (no-op)

### SwapRequested
- **User has initiated a swap request**
- **Context:** `swapId`, `requesterId`
- **Transitions:**
  - `WITNESS_REQUIRED` → SwapWitnessPending
  - `CANCEL` → Denied
  - `RESET` → Idle

### SwapWitnessPending
- **Waiting for witness confirmation (e.g., SMS verification)**
- **Context:** `witnessId`, `smsCode`, `phoneNumber` (optional)
- **Transitions:**
  - `SMS_RECEIVED` → SwapWitnessPending (self-transition, updates context)
  - `WITNESS_CONFIRMED` (confirmed=true) → ManagerApprovalPending
  - `WITNESS_CONFIRMED` (confirmed=false) → Denied
  - `MANAGER_REVIEW_REQUIRED` → ManagerApprovalPending
  - `CANCEL` → Denied
  - `RESET` → Idle

### ManagerApprovalPending
- **Waiting for manager approval**
- **Context:** `managerId`
- **Transitions:**
  - `MANAGER_APPROVED` → Approved
  - `MANAGER_DENIED` → Denied
  - `CANCEL` → Denied
  - `RESET` → Idle

### Approved
- **Terminal state** - Swap has been approved
- **Context:** `managerId`, `approvalNotes` (optional)
- **Transitions:**
  - `RESET` → Idle (only way out)

### Denied
- **Terminal state** - Swap has been denied/cancelled
- **Context:** `managerId` (if denied by manager), `denialReason` or `cancelReason`
- **Transitions:**
  - `RESET` → Idle (only way out)

## Event Types

| Event | Payload | Description |
|-------|---------|-------------|
| `SWAP_REQUESTED` | `swapId`, `requesterId` | User initiates swap |
| `WITNESS_REQUIRED` | `witnessId` | System requires witness |
| `SMS_RECEIVED` | `code`, `phoneNumber` | SMS verification code received |
| `WITNESS_CONFIRMED` | `witnessId`, `confirmed` | Witness confirms or denies |
| `MANAGER_REVIEW_REQUIRED` | `managerId` | Manager review needed |
| `MANAGER_APPROVED` | `managerId`, `approvalNotes?` | Manager approves swap |
| `MANAGER_DENIED` | `managerId`, `denialReason` | Manager denies swap |
| `CANCEL` | `reason` | Swap cancelled |
| `RESET` | - | Reset to Idle state |

## Design Principles

1. **Idempotency**: Same event in same state has no effect
2. **Type Safety**: All states and events are strictly typed
3. **Fail-Fast**: Invalid transitions throw errors immediately
4. **Audit Trail**: History tracks all state changes
5. **Terminal States**: Approved and Denied are final (only RESET allowed)

