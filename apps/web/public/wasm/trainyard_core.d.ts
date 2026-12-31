/* tslint:disable */
/* eslint-disable */

/**
 * Imports one caller-provided legacy 7×7 x-major `parsed_map`.
 *
 * The returned JSON is always one of these envelopes:
 *
 * - `{"ok":true,"puzzle":{...},"solution":{...}}`
 * - `{"ok":false,"error":{"code":"...","message":"..."}}`
 *
 * IDs are limited to 96 ASCII characters. They must begin with a letter or
 * digit and may otherwise contain letters, digits, `.`, `_`, `-`, or `:`.
 * Maps larger than 16 KiB are rejected before parsing.
 */
export function import_legacy_puzzle_json(puzzle_id: string, parsed_map: string): string;

/**
 * Runs a canonical JSON puzzle/solution pair and always returns JSON.
 *
 * Decode or validation failures are represented as `status: "invalid"` rather
 * than JavaScript exceptions, which keeps browser and native callers aligned.
 */
export function run_solution_json(puzzle_json: string, solution_json: string, max_ticks: number): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly import_legacy_puzzle_json: (a: number, b: number, c: number, d: number) => [number, number];
    readonly run_solution_json: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
