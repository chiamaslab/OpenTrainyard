//! Renderer-independent deterministic rules for OpenTrainyard.
//!
//! The public data model is deliberately serde-first so the same engine can be
//! used from native Rust, a server, or WebAssembly.

mod legacy;
mod model;
mod simulation;

pub use legacy::{parse_legacy_grid, parse_legacy_grid_with_id, LegacyGrid, LegacyParseError};
pub use model::{
    mix_colors, Color, Piece, Puzzle, RunEvent, RunEventKind, RunResult, RunStatus, Side, Solution,
    SolutionMetrics, TrackCell, TrackSegment, BOARD_HEIGHT, BOARD_WIDTH, CLASSIC_RULESET,
    SCHEMA_VERSION,
};
pub use simulation::run_solution;

#[cfg(feature = "wasm")]
use wasm_bindgen::prelude::*;

/// Runs a canonical JSON puzzle/solution pair and always returns JSON.
///
/// Decode or validation failures are represented as `status: "invalid"` rather
/// than JavaScript exceptions, which keeps browser and native callers aligned.
#[cfg_attr(feature = "wasm", wasm_bindgen)]
pub fn run_solution_json(puzzle_json: &str, solution_json: &str, max_ticks: u32) -> String {
    let puzzle = match serde_json::from_str::<Puzzle>(puzzle_json) {
        Ok(puzzle) => puzzle,
        Err(error) => {
            return encode_result(RunResult::invalid(
                format!("invalid puzzle JSON: {error}"),
                SolutionMetrics {
                    track_count: 0,
                    double_track_count: 0,
                },
            ));
        }
    };

    let solution = match serde_json::from_str::<Solution>(solution_json) {
        Ok(solution) => solution,
        Err(error) => {
            return encode_result(RunResult::invalid(
                format!("invalid solution JSON: {error}"),
                SolutionMetrics {
                    track_count: 0,
                    double_track_count: 0,
                },
            ));
        }
    };

    encode_result(run_solution(&puzzle, &solution, max_ticks))
}

/// Imports one caller-provided legacy 7×7 x-major `parsed_map`.
///
/// The returned JSON is always one of these envelopes:
///
/// - `{"ok":true,"puzzle":{...},"solution":{...}}`
/// - `{"ok":false,"error":{"code":"...","message":"..."}}`
///
/// IDs are limited to 96 ASCII characters. They must begin with a letter or
/// digit and may otherwise contain letters, digits, `.`, `_`, `-`, or `:`.
/// Maps larger than 16 KiB are rejected before parsing.
#[cfg_attr(feature = "wasm", wasm_bindgen)]
pub fn import_legacy_puzzle_json(puzzle_id: &str, parsed_map: &str) -> String {
    if let Err(message) = validate_legacy_puzzle_id(puzzle_id) {
        return encode_legacy_import_error("invalid_id", message);
    }

    if parsed_map.len() > MAX_LEGACY_MAP_BYTES {
        return encode_legacy_import_error(
            "input_too_large",
            format!("legacy map must not exceed {MAX_LEGACY_MAP_BYTES} bytes"),
        );
    }

    match parse_legacy_grid_with_id(puzzle_id, parsed_map) {
        Ok(legacy) => encode_json(&LegacyImportSuccess {
            ok: true,
            puzzle: legacy.puzzle,
            solution: legacy.solution,
        }),
        Err(error) => encode_legacy_import_error("invalid_map", error.to_string()),
    }
}

fn encode_result(result: RunResult) -> String {
    serde_json::to_string(&result).unwrap_or_else(|error| {
        format!(
            "{{\"status\":\"invalid\",\"ticks\":0,\"trackCount\":0,\
             \"doubleTrackCount\":0,\"message\":\"result encoding failed: {error}\",\
             \"events\":[]}}"
        )
    })
}

const MAX_LEGACY_PUZZLE_ID_BYTES: usize = 96;
const MAX_LEGACY_MAP_BYTES: usize = 16 * 1024;
const LEGACY_ENCODING_ERROR_JSON: &str = concat!(
    "{\"ok\":false,\"error\":{\"code\":\"encoding_failed\",",
    "\"message\":\"legacy import result encoding failed\"}}"
);

#[derive(serde::Serialize)]
struct LegacyImportSuccess {
    ok: bool,
    puzzle: Puzzle,
    solution: Solution,
}

#[derive(serde::Serialize)]
struct LegacyImportFailure {
    ok: bool,
    error: LegacyImportFailureDetail,
}

#[derive(serde::Serialize)]
struct LegacyImportFailureDetail {
    code: &'static str,
    message: String,
}

fn validate_legacy_puzzle_id(puzzle_id: &str) -> Result<(), String> {
    if puzzle_id.is_empty() {
        return Err("puzzle id cannot be empty".to_owned());
    }
    if puzzle_id.len() > MAX_LEGACY_PUZZLE_ID_BYTES {
        return Err(format!(
            "puzzle id must not exceed {MAX_LEGACY_PUZZLE_ID_BYTES} bytes"
        ));
    }

    let mut characters = puzzle_id.chars();
    let first = characters
        .next()
        .ok_or_else(|| "puzzle id cannot be empty".to_owned())?;
    if !first.is_ascii_alphanumeric() {
        return Err("puzzle id must begin with an ASCII letter or digit".to_owned());
    }
    if !characters.all(|character| {
        character.is_ascii_alphanumeric() || matches!(character, '.' | '_' | '-' | ':')
    }) {
        return Err(
            "puzzle id may contain only ASCII letters, digits, `.`, `_`, `-`, or `:`".to_owned(),
        );
    }

    Ok(())
}

fn encode_legacy_import_error(code: &'static str, message: String) -> String {
    encode_json(&LegacyImportFailure {
        ok: false,
        error: LegacyImportFailureDetail { code, message },
    })
}

fn encode_json(value: &impl serde::Serialize) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| LEGACY_ENCODING_ERROR_JSON.to_owned())
}
