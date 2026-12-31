use trainyard_core::import_legacy_puzzle_json;

const QUEUED_BEND: &str = include_str!("fixtures/queued-bend.txt");

fn import(puzzle_id: &str, parsed_map: &str) -> serde_json::Value {
    serde_json::from_str(&import_legacy_puzzle_json(puzzle_id, parsed_map))
        .expect("legacy import bridge must always return JSON")
}

#[test]
fn bridge_returns_canonical_puzzle_and_embedded_solution() {
    let response = import("legacy:queued-bend", QUEUED_BEND);

    assert_eq!(response["ok"], true);
    assert_eq!(response["puzzle"]["id"], "legacy:queued-bend");
    assert_eq!(response["puzzle"]["schemaVersion"], 1);
    assert_eq!(response["puzzle"]["ruleset"], "classic@1");
    assert_eq!(response["puzzle"]["width"], 7);
    assert_eq!(response["puzzle"]["height"], 7);
    assert_eq!(response["solution"]["puzzleId"], "legacy:queued-bend");
    assert_eq!(response["solution"]["schemaVersion"], 1);
    assert_eq!(response["solution"]["tracks"].as_array().unwrap().len(), 5);
}

#[test]
fn bridge_rejects_unsafe_ids_with_structured_errors() {
    for puzzle_id in [
        "",
        ":legacy",
        "../legacy",
        "legacy/queued-bend",
        "legacy queued-bend",
        "légacy:queued-bend",
    ] {
        let response = import(puzzle_id, QUEUED_BEND);

        assert_eq!(response["ok"], false, "{puzzle_id:?}");
        assert_eq!(response["error"]["code"], "invalid_id", "{puzzle_id:?}");
        assert!(response["error"]["message"].is_string(), "{puzzle_id:?}");
        assert!(response.get("puzzle").is_none(), "{puzzle_id:?}");
    }

    let too_long = format!("a{}", "b".repeat(96));
    let response = import(&too_long, QUEUED_BEND);
    assert_eq!(response["ok"], false);
    assert_eq!(response["error"]["code"], "invalid_id");
}

#[test]
fn bridge_returns_structured_map_errors_instead_of_panicking() {
    for parsed_map in ["", "00", "💥", "00\n00\n00\n00\n00\n00\n00"] {
        let response = import("legacy:malformed", parsed_map);

        assert_eq!(response["ok"], false, "{parsed_map:?}");
        assert_eq!(response["error"]["code"], "invalid_map", "{parsed_map:?}");
        assert!(response["error"]["message"].is_string(), "{parsed_map:?}");
    }
}

#[test]
fn bridge_rejects_oversize_maps_before_parsing() {
    let response = import("legacy:oversize", &"0".repeat(16 * 1024 + 1));

    assert_eq!(response["ok"], false);
    assert_eq!(response["error"]["code"], "input_too_large");
}

#[test]
fn bridge_imports_all_outlet_directions_colors_and_nonempty_goal_masks() {
    for direction in ["t", "b", "l", "r"] {
        for color in ["r", "b", "y", "o", "g", "p", "z"] {
            for mask in 1u8..=15 {
                let id = format!("test:ports:{direction}:{color}:{mask}");
                let grid = format!(
                    "00 00 00 00 00 00 00
00 00 00 00 00 00 00
00 00 00 00 S{direction}_{color} 00 00
00 MM 00 00 00 00 00
00 00 00 00 00 00 00
00 00 E{mask:04b}_{color} 00 00 00 00
00 00 00 00 00 00 00"
                );
                let response = import(&id, &grid);
                assert_eq!(response["ok"], true, "{id}: {response}");
                assert_eq!(response["puzzle"]["id"], id);
                let pieces = &response["puzzle"]["pieces"];
                assert_eq!(pieces[0]["queue"], pieces[2]["required"]);
                let sides = pieces[2]["acceptedSides"].as_array().unwrap();
                assert_eq!(sides.len(), mask.count_ones() as usize);
            }
        }
    }
}
