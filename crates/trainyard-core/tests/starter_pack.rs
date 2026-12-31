use std::{fs, path::PathBuf};

use serde_json::Value;
use trainyard_core::{
    run_solution, Color, Puzzle, RunEventKind, RunStatus, Solution, CLASSIC_RULESET, SCHEMA_VERSION,
};

fn starter_pack_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packs/starter")
}

#[test]
fn every_published_starter_reference_solution_runs_in_core() {
    let root = starter_pack_root();
    let manifest: Value = serde_json::from_str(
        &fs::read_to_string(root.join("manifest.json")).expect("starter manifest must exist"),
    )
    .expect("starter manifest must be JSON");
    let collection: Value = serde_json::from_str(
        &fs::read_to_string(root.join("collections/beginner.collection.json"))
            .expect("starter collection must exist"),
    )
    .expect("starter collection must be JSON");

    let files = manifest["files"]
        .as_array()
        .expect("manifest files must be an array");
    let entries = collection["entries"]
        .as_array()
        .expect("collection entries must be an array");
    assert_eq!(entries.len(), 42);

    for entry in entries {
        let puzzle_id = entry["puzzleId"]
            .as_str()
            .expect("collection puzzle id must be a string");
        let solution_id = entry["recommendedSolutionId"]
            .as_str()
            .expect("recommended solution id must be a string");
        let path_for = |id: &str| {
            files
                .iter()
                .find(|file| file["id"].as_str() == Some(id))
                .and_then(|file| file["path"].as_str())
                .expect("collection reference must resolve through the manifest")
        };

        let puzzle_json =
            fs::read_to_string(root.join(path_for(puzzle_id))).expect("puzzle file must exist");
        let solution_json =
            fs::read_to_string(root.join(path_for(solution_id))).expect("solution file must exist");
        let puzzle: Puzzle =
            serde_json::from_str(&puzzle_json).expect("puzzle must fit the core DTO");
        let solution: Solution =
            serde_json::from_str(&solution_json).expect("solution must fit the core DTO");

        assert_eq!(puzzle.schema_version, SCHEMA_VERSION);
        assert_eq!(puzzle.ruleset, CLASSIC_RULESET);
        assert_eq!(puzzle.id, puzzle_id);
        assert_eq!(solution.schema_version, SCHEMA_VERSION);
        assert_eq!(solution.puzzle_id, puzzle.id);

        let result = run_solution(&puzzle, &solution, 64);
        assert_eq!(result.status, RunStatus::Solved, "{puzzle_id}");
        assert_eq!(
            result.track_count as usize,
            solution.tracks.len(),
            "{puzzle_id}"
        );
        assert_eq!(
            result.double_track_count as usize,
            solution
                .tracks
                .iter()
                .filter(|track| track.segments.len() == 2)
                .count(),
            "{puzzle_id}"
        );
        let mut expected_colors: Vec<_> = puzzle
            .pieces
            .iter()
            .flat_map(|piece| match piece {
                trainyard_core::Piece::Goal { required, .. } => required.clone(),
                _ => Vec::new(),
            })
            .collect();
        let mut delivered_colors: Vec<_> = result
            .events
            .iter()
            .filter(|event| event.kind == RunEventKind::Delivered)
            .filter_map(|event| event.color)
            .collect();
        expected_colors.sort();
        delivered_colors.sort();
        assert_eq!(delivered_colors, expected_colors, "{puzzle_id}");

        if puzzle_id == "starter:primary-schedule" {
            let merge_events: Vec<_> = result
                .events
                .iter()
                .filter(|event| event.kind == RunEventKind::Mixed)
                .collect();
            assert_eq!(merge_events.len(), 3);
            assert!(merge_events.iter().all(|event| event.train_ids.len() == 2));
            assert_eq!(
                merge_events
                    .iter()
                    .filter_map(|event| event.color)
                    .collect::<Vec<_>>(),
                vec![Color::Purple, Color::Green, Color::Orange]
            );
        }

        if puzzle_id == "starter:split-and-blend" {
            assert_eq!(
                result
                    .events
                    .iter()
                    .filter(|event| event.kind == RunEventKind::Split)
                    .count(),
                1
            );
            assert_eq!(
                result
                    .events
                    .iter()
                    .filter(|event| event.kind == RunEventKind::Mixed)
                    .count(),
                1
            );
        }

        if puzzle_id == "starter:second-pass" {
            assert_eq!(
                result
                    .events
                    .iter()
                    .filter(|event| event.kind == RunEventKind::Split)
                    .count(),
                2
            );
        }
    }
}
