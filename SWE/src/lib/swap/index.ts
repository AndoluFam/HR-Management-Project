/**
 * Why: Public API for the swap state machine. Exports the class-based implementation
 * as the default (simpler, "dumb" code), and XState version as an alternative.
 * Types are exported for use in other parts of the application.
 */

export { SwapStateMachine } from "./state-machine";
export { swapMachine } from "./xstate-machine";
export type {
  SwapState,
  SwapEvent,
  SwapContext,
  SwapStateMachineState,
} from "./types";

