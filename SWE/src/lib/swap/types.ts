/**
 * Why: Strict type definitions for the swap state machine. Using discriminated unions
 * ensures type safety - TypeScript will narrow types based on the state, preventing
 * invalid state/event combinations at compile time. Each state carries only the data
 * relevant to that state, avoiding null checks and undefined errors.
 */

/**
 * All possible states in the swap state machine.
 * Why: Using string literal union for exhaustiveness checking in switch statements.
 */
export type SwapState =
  | "Idle"
  | "SwapRequested"
  | "SwapWitnessPending"
  | "ManagerApprovalPending"
  | "Approved"
  | "Denied";

/**
 * All possible events that trigger state transitions.
 * Why: Strict event types prevent typos and ensure only valid events can be dispatched.
 * Each event may carry context data needed for the transition.
 */
export type SwapEvent =
  | { type: "SWAP_REQUESTED"; swapId: string; requesterId: string }
  | { type: "WITNESS_REQUIRED"; witnessId: string }
  | { type: "SMS_RECEIVED"; code: string; phoneNumber: string }
  | { type: "WITNESS_CONFIRMED"; witnessId: string; confirmed: boolean }
  | { type: "MANAGER_REVIEW_REQUIRED"; managerId: string }
  | { type: "MANAGER_APPROVED"; managerId: string; approvalNotes?: string }
  | { type: "MANAGER_DENIED"; managerId: string; denialReason: string }
  | { type: "CANCEL"; reason: string }
  | { type: "RESET" };

/**
 * State context data structure.
 * Why: Immutable context that accumulates data as the swap progresses. Each state
 * transition can add or update context fields. This ensures we have all necessary
 * information for audit trails and business logic without storing it in the state name.
 */
export interface SwapContext {
  swapId?: string;
  requesterId?: string;
  witnessId?: string;
  managerId?: string;
  smsCode?: string;
  phoneNumber?: string;
  approvalNotes?: string;
  denialReason?: string;
  cancelReason?: string;
  timestamp: number;
  history: Array<{ state: SwapState; timestamp: number; event: SwapEvent["type"] }>;
}

/**
 * Complete state machine state including current state and context.
 * Why: Encapsulates both the state and its associated data. This is what gets
 * persisted/transmitted, ensuring state and context stay together.
 */
export interface SwapStateMachineState {
  state: SwapState;
  context: SwapContext;
}

