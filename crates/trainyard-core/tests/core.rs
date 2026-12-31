use trainyard_core::{
    mix_colors, parse_legacy_grid_with_id, run_solution, run_solution_json, Color, Piece, Puzzle,
    RunEvent, RunEventKind, RunStatus, Side, Solution, TrackCell, TrackSegment,
};

fn segment(first: Side, second: Side) -> TrackSegment {
    TrackSegment::new(first, second)
}

#[test]
fn first_delivery_golden_solution_is_solved() {
    let puzzle = Puzzle::classic(
        "starter:first-delivery",
        vec![
            Piece::Outlet {
                x: 1,
                y: 5,
                direction: Side::Right,
                queue: vec![Color::Red],
            },
            Piece::Goal {
                x: 5,
                y: 1,
                accepted_sides: vec![Side::Left],
                required: vec![Color::Red],
            },
        ],
    );
    let solution = Solution::new(
        puzzle.id.clone(),
        vec![
            TrackCell::single(2, 5, segment(Side::Left, Side::Top)),
            TrackCell::single(2, 4, segment(Side::Top, Side::Bottom)),
            TrackCell::single(2, 3, segment(Side::Top, Side::Bottom)),
            TrackCell::single(2, 2, segment(Side::Top, Side::Bottom)),
            TrackCell::single(2, 1, segment(Side::Bottom, Side::Right)),
            TrackCell::single(3, 1, segment(Side::Left, Side::Right)),
            TrackCell::single(4, 1, segment(Side::Left, Side::Right)),
        ],
    );

    let result = run_solution(&puzzle, &solution, 32);

    assert_eq!(result.status, RunStatus::Solved);
    assert_eq!(result.track_count, 7);
    assert_eq!(result.double_track_count, 0);
    assert!(result
        .events
        .iter()
        .any(|event| { event.kind == RunEventKind::Delivered && event.color == Some(Color::Red) }));
}

#[test]
fn rocks_block_trains_and_cannot_contain_track() {
    let puzzle = Puzzle::classic(
        "test:rock",
        vec![
            Piece::Outlet {
                x: 1,
                y: 3,
                direction: Side::Right,
                queue: vec![Color::Red],
            },
            Piece::Rock { x: 3, y: 3 },
            Piece::Goal {
                x: 5,
                y: 3,
                accepted_sides: vec![Side::Left],
                required: vec![Color::Red],
            },
        ],
    );
    let into_rock = Solution::new(
        puzzle.id.clone(),
        vec![TrackCell::single(2, 3, segment(Side::Left, Side::Right))],
    );
    assert_eq!(
        run_solution(&puzzle, &into_rock, 16).status,
        RunStatus::Crashed
    );

    let on_rock = Solution::new(
        puzzle.id.clone(),
        vec![TrackCell::single(3, 3, segment(Side::Left, Side::Right))],
    );
    assert_eq!(
        run_solution(&puzzle, &on_rock, 16).status,
        RunStatus::Invalid
    );
}

#[test]
fn legacy_grid_reads_x_major_coordinates_and_preserves_queue_order() {
    let grid = include_str!("fixtures/queued-bend.txt");
    let parsed = parse_legacy_grid_with_id("legacy:queued-bend", grid).unwrap();

    assert_eq!(
        parsed.puzzle.pieces,
        vec![
            Piece::Outlet {
                x: 2,
                y: 1,
                direction: Side::Bottom,
                queue: vec![Color::Blue, Color::Yellow],
            },
            Piece::Goal {
                x: 4,
                y: 5,
                accepted_sides: vec![Side::Top],
                required: vec![Color::Blue, Color::Yellow],
            },
        ]
    );
    assert_eq!(
        parsed.solution.tracks,
        vec![
            TrackCell::single(2, 2, segment(Side::Top, Side::Bottom)),
            TrackCell::single(2, 3, segment(Side::Top, Side::Right)),
            TrackCell::single(3, 3, segment(Side::Left, Side::Right)),
            TrackCell::single(4, 3, segment(Side::Left, Side::Bottom)),
            TrackCell::single(4, 4, segment(Side::Top, Side::Bottom)),
        ]
    );
    assert_eq!(
        run_solution(&parsed.puzzle, &parsed.solution, 16).status,
        RunStatus::Solved
    );

    let unsolved = Solution::new(parsed.puzzle.id.clone(), Vec::new());
    assert_eq!(
        run_solution(&parsed.puzzle, &unsolved, 16).status,
        RunStatus::Crashed
    );
}

#[test]
fn legacy_import_splits_fixed_pieces_from_embedded_tracks() {
    let legacy = "\
00 00 00 00 00 00 00
00 MM 01 52 r5 D3 00
00 00 00 00 00 00 00
00 00 00 00 00 00 00
00 00 00 00 00 00 00
00 00 00 00 00 00 00
00 00 00 00 00 00 00";
    let parsed = parse_legacy_grid_with_id("legacy:token-coverage", legacy).unwrap();

    assert!(parsed.puzzle.pieces.contains(&Piece::Rock { x: 1, y: 1 }));
    assert!(parsed.puzzle.pieces.contains(&Piece::Painter {
        x: 1,
        y: 4,
        segment: segment(Side::Left, Side::Right),
        color: Color::Red,
    }));
    assert!(parsed.puzzle.pieces.contains(&Piece::Splitter {
        x: 1,
        y: 5,
        input: Side::Left,
    }));
    assert_eq!(
        parsed.solution.tracks,
        vec![
            TrackCell::single(1, 2, segment(Side::Top, Side::Left)),
            TrackCell::double(
                1,
                3,
                segment(Side::Left, Side::Right),
                segment(Side::Top, Side::Bottom),
                0,
            ),
        ]
    );
    assert_eq!(parsed.solution.metrics().track_count, 2);
    assert_eq!(parsed.solution.metrics().double_track_count, 1);
}

#[test]
fn movement_events_trace_a_train_through_a_switch() {
    let puzzle = Puzzle::classic(
        "test:switch-movement",
        vec![
            Piece::Outlet {
                x: 1,
                y: 3,
                direction: Side::Right,
                queue: vec![Color::Red],
            },
            Piece::Goal {
                x: 3,
                y: 1,
                accepted_sides: vec![Side::Bottom],
                required: vec![Color::Red],
            },
        ],
    );
    let solution = Solution::new(
        puzzle.id.clone(),
        vec![
            TrackCell::single(2, 3, segment(Side::Left, Side::Right)),
            TrackCell::double(
                3,
                3,
                segment(Side::Left, Side::Top),
                segment(Side::Left, Side::Bottom),
                0,
            ),
            TrackCell::single(3, 2, segment(Side::Top, Side::Bottom)),
        ],
    );

    let result = run_solution(&puzzle, &solution, 16);
    let movement_path: Vec<_> = result
        .events
        .iter()
        .filter(|event| event.kind == RunEventKind::Moved && event.train_id == Some(1))
        .map(|event| {
            (
                (event.from_x.unwrap(), event.from_y.unwrap()),
                (event.to_x.unwrap(), event.to_y.unwrap()),
                event.color.unwrap(),
            )
        })
        .collect();

    assert_eq!(result.status, RunStatus::Solved);
    assert_eq!(
        movement_path,
        vec![
            ((1, 3), (2, 3), Color::Red),
            ((2, 3), (3, 3), Color::Red),
            ((3, 3), (3, 2), Color::Red),
            ((3, 2), (3, 1), Color::Red),
        ]
    );
    assert!(result.events.iter().any(|event| {
        event.kind == RunEventKind::SwitchChanged
            && event.x == Some(3)
            && event.y == Some(3)
            && event.active == Some(1)
    }));
}

#[test]
fn active_switch_segment_is_selected_and_toggles_after_each_departure() {
    let puzzle = Puzzle::classic(
        "test:alternating-switch",
        vec![
            Piece::Outlet {
                x: 1,
                y: 3,
                direction: Side::Right,
                queue: vec![Color::Red, Color::Red],
            },
            Piece::Goal {
                x: 3,
                y: 1,
                accepted_sides: vec![Side::Bottom],
                required: vec![Color::Red],
            },
            Piece::Goal {
                x: 3,
                y: 5,
                accepted_sides: vec![Side::Top],
                required: vec![Color::Red],
            },
        ],
    );
    let solution = Solution::new(
        puzzle.id.clone(),
        vec![
            TrackCell::single(2, 3, segment(Side::Left, Side::Right)),
            TrackCell::double(
                3,
                3,
                segment(Side::Left, Side::Top),
                segment(Side::Left, Side::Bottom),
                1,
            ),
            TrackCell::single(3, 2, segment(Side::Top, Side::Bottom)),
            TrackCell::single(3, 4, segment(Side::Top, Side::Bottom)),
        ],
    );

    let result = run_solution(&puzzle, &solution, 16);
    let switch_departures: Vec<_> = result
        .events
        .iter()
        .filter(|event| {
            event.kind == RunEventKind::Moved && event.from_x == Some(3) && event.from_y == Some(3)
        })
        .map(|event| {
            (
                event.train_id.unwrap(),
                event.to_x.unwrap(),
                event.to_y.unwrap(),
            )
        })
        .collect();
    let active_changes: Vec<_> = result
        .events
        .iter()
        .filter(|event| event.kind == RunEventKind::SwitchChanged)
        .map(|event| event.active.unwrap())
        .collect();

    assert_eq!(result.status, RunStatus::Solved);
    assert_eq!(switch_departures, vec![(1, 3, 4), (2, 3, 2)]);
    assert_eq!(active_changes, vec![0, 1]);
}

#[test]
fn exactly_the_twelve_three_way_double_tracks_are_switches() {
    let left_top = segment(Side::Left, Side::Top);
    let top_bottom = segment(Side::Top, Side::Bottom);
    let top_right = segment(Side::Top, Side::Right);
    let left_bottom = segment(Side::Left, Side::Bottom);
    let left_right = segment(Side::Left, Side::Right);
    let bottom_right = segment(Side::Bottom, Side::Right);
    let segments = [
        left_top,
        top_bottom,
        top_right,
        left_bottom,
        left_right,
        bottom_right,
    ];
    let passive_pairs = [
        (left_right, top_bottom),
        (left_top, bottom_right),
        (left_bottom, top_right),
    ];
    let mut switch_count = 0;

    for (first_index, first) in segments.iter().enumerate() {
        for second in &segments[(first_index + 1)..] {
            let track = TrackCell::double(3, 3, *first, *second, 0);
            let expected_switch = !passive_pairs.iter().any(|(left, right)| {
                (*first == *left && *second == *right) || (*first == *right && *second == *left)
            });

            assert_eq!(
                track.is_switch(),
                expected_switch,
                "unexpected classification for {first:?} + {second:?}"
            );
            switch_count += usize::from(track.is_switch());
        }
    }

    assert_eq!(switch_count, 12);
    assert!(!TrackCell::single(3, 3, left_right).is_switch());
    assert!(!TrackCell::double(3, 3, left_right, left_right, 0).is_switch());
}

#[test]
fn disjoint_corner_double_tracks_never_toggle() {
    let cases = [
        (
            "left-top plus bottom-right",
            1,
            2,
            Side::Right,
            segment(Side::Left, Side::Top),
            segment(Side::Bottom, Side::Right),
        ),
        (
            "top-right plus left-bottom",
            5,
            4,
            Side::Left,
            segment(Side::Top, Side::Right),
            segment(Side::Left, Side::Bottom),
        ),
    ];

    for (label, outlet_x, feeder_x, direction, used_route, other_route) in cases {
        for active in 0..2 {
            let puzzle = Puzzle::classic(
                format!("test:passive-corners-{outlet_x}-{active}"),
                vec![
                    Piece::Outlet {
                        x: outlet_x,
                        y: 3,
                        direction,
                        queue: vec![Color::Red],
                    },
                    Piece::Goal {
                        x: 3,
                        y: 1,
                        accepted_sides: vec![Side::Bottom],
                        required: vec![Color::Red],
                    },
                ],
            );
            let solution = Solution::new(
                puzzle.id.clone(),
                vec![
                    TrackCell::single(feeder_x, 3, segment(Side::Left, Side::Right)),
                    TrackCell::double(3, 3, used_route, other_route, active),
                    TrackCell::single(3, 2, segment(Side::Top, Side::Bottom)),
                ],
            );

            let result = run_solution(&puzzle, &solution, 16);

            assert_eq!(
                result.status,
                RunStatus::Solved,
                "{label}, active route {active}"
            );
            assert!(
                result
                    .events
                    .iter()
                    .all(|event| event.kind != RunEventKind::SwitchChanged),
                "{label}, active route {active}"
            );
            assert!(result.events.iter().any(|event| {
                event.kind == RunEventKind::Moved
                    && event.from_x == Some(3)
                    && event.from_y == Some(3)
                    && event.to_x == Some(3)
                    && event.to_y == Some(2)
            }));
        }
    }
}

#[test]
fn perpendicular_trains_mix_at_a_crossing() {
    let puzzle = Puzzle::classic(
        "test:mixing",
        vec![
            Piece::Outlet {
                x: 1,
                y: 3,
                direction: Side::Right,
                queue: vec![Color::Red],
            },
            Piece::Outlet {
                x: 3,
                y: 1,
                direction: Side::Bottom,
                queue: vec![Color::Blue],
            },
            Piece::Goal {
                x: 5,
                y: 3,
                accepted_sides: vec![Side::Left],
                required: vec![Color::Purple],
            },
            Piece::Goal {
                x: 3,
                y: 5,
                accepted_sides: vec![Side::Top],
                required: vec![Color::Purple],
            },
        ],
    );
    let solution = Solution::new(
        puzzle.id.clone(),
        vec![
            TrackCell::single(2, 3, segment(Side::Left, Side::Right)),
            TrackCell::single(3, 2, segment(Side::Top, Side::Bottom)),
            TrackCell::double(
                3,
                3,
                segment(Side::Left, Side::Right),
                segment(Side::Top, Side::Bottom),
                0,
            ),
            TrackCell::single(4, 3, segment(Side::Left, Side::Right)),
            TrackCell::single(3, 4, segment(Side::Top, Side::Bottom)),
        ],
    );

    let result = run_solution(&puzzle, &solution, 20);

    assert_eq!(mix_colors(Color::Red, Color::Blue), Color::Purple);
    assert_eq!(result.status, RunStatus::Solved);
    assert_eq!(result.track_count, 5);
    assert_eq!(result.double_track_count, 1);
    assert!(result.events.iter().any(|event| {
        event.kind == RunEventKind::Mixed
            && event.x == Some(3)
            && event.y == Some(3)
            && event.color == Some(Color::Purple)
    }));
    let crossing_departures: Vec<_> = result
        .events
        .iter()
        .filter(|event| {
            event.kind == RunEventKind::Moved && event.from_x == Some(3) && event.from_y == Some(3)
        })
        .map(|event| {
            (
                event.train_id.unwrap(),
                event.to_x.unwrap(),
                event.to_y.unwrap(),
                event.color.unwrap(),
            )
        })
        .collect();
    assert_eq!(
        crossing_departures,
        vec![(1, 4, 3, Color::Purple), (2, 3, 4, Color::Purple)]
    );
}

#[test]
fn merged_train_events_preserve_each_move_and_identify_the_survivor() {
    let puzzle = Puzzle::classic(
        "test:merge-replay",
        vec![
            Piece::Outlet {
                x: 1,
                y: 3,
                direction: Side::Right,
                queue: vec![Color::Red],
            },
            Piece::Outlet {
                x: 3,
                y: 1,
                direction: Side::Bottom,
                queue: vec![Color::Blue],
            },
            Piece::Goal {
                x: 5,
                y: 3,
                accepted_sides: vec![Side::Left],
                required: vec![Color::Purple],
            },
        ],
    );
    let solution = Solution::new(
        puzzle.id.clone(),
        vec![
            TrackCell::single(2, 3, segment(Side::Left, Side::Right)),
            TrackCell::single(3, 2, segment(Side::Top, Side::Bottom)),
            TrackCell::double(
                3,
                3,
                segment(Side::Left, Side::Right),
                segment(Side::Top, Side::Right),
                0,
            ),
            TrackCell::single(4, 3, segment(Side::Left, Side::Right)),
        ],
    );

    let result = run_solution(&puzzle, &solution, 20);
    let merged_moves: Vec<_> = result
        .events
        .iter()
        .filter(|event| {
            event.kind == RunEventKind::Moved
                && event.tick == 3
                && event.from_x == Some(3)
                && event.from_y == Some(3)
        })
        .map(|event| {
            (
                event.train_id.unwrap(),
                event.to_x.unwrap(),
                event.to_y.unwrap(),
                event.color.unwrap(),
            )
        })
        .collect();
    let merge = result
        .events
        .iter()
        .find(|event| event.kind == RunEventKind::Mixed && event.tick == 3)
        .expect("merge event");

    assert_eq!(result.status, RunStatus::Solved);
    assert_eq!(
        merged_moves,
        vec![(1, 4, 3, Color::Red), (2, 4, 3, Color::Blue)]
    );
    assert_eq!(merge.train_id, Some(1));
    assert_eq!(merge.train_ids, vec![1, 2]);
    assert_eq!(merge.color, Some(Color::Purple));
}

#[test]
fn painters_and_splitters_apply_classic_colors() {
    let painter_puzzle = Puzzle::classic(
        "test:painter",
        vec![
            Piece::Outlet {
                x: 1,
                y: 3,
                direction: Side::Right,
                queue: vec![Color::Red],
            },
            Piece::Painter {
                x: 2,
                y: 3,
                segment: segment(Side::Left, Side::Right),
                color: Color::Blue,
            },
            Piece::Goal {
                x: 4,
                y: 3,
                accepted_sides: vec![Side::Left],
                required: vec![Color::Blue],
            },
        ],
    );
    let painter_solution = Solution::new(
        painter_puzzle.id.clone(),
        vec![TrackCell::single(3, 3, segment(Side::Left, Side::Right))],
    );
    assert_eq!(
        run_solution(&painter_puzzle, &painter_solution, 12).status,
        RunStatus::Solved
    );

    let splitter_puzzle = Puzzle::classic(
        "test:splitter",
        vec![
            Piece::Outlet {
                x: 3,
                y: 5,
                direction: Side::Top,
                queue: vec![Color::Orange],
            },
            Piece::Splitter {
                x: 3,
                y: 4,
                input: Side::Bottom,
            },
            Piece::Goal {
                x: 2,
                y: 4,
                accepted_sides: vec![Side::Right],
                required: vec![Color::Yellow],
            },
            Piece::Goal {
                x: 4,
                y: 4,
                accepted_sides: vec![Side::Left],
                required: vec![Color::Red],
            },
        ],
    );
    let splitter_solution = Solution::new(splitter_puzzle.id.clone(), Vec::new());
    let splitter_result = run_solution(&splitter_puzzle, &splitter_solution, 12);
    assert_eq!(splitter_result.status, RunStatus::Solved);
    let split = splitter_result
        .events
        .iter()
        .find(|event| event.kind == RunEventKind::Split)
        .expect("split event");
    assert_eq!(split.train_id, Some(1));
    assert_eq!(split.train_ids, vec![1, 2]);
    assert_eq!(split.colors, vec![Color::Yellow, Color::Red]);
}

#[test]
fn canonical_wire_json_round_trips_and_wasm_entrypoint_returns_json() {
    let puzzle_json = r#"{
        "schemaVersion": 1,
        "id": "wire:test",
        "ruleset": "classic@1",
        "width": 7,
        "height": 7,
        "pieces": [
            {"kind":"outlet","x":1,"y":3,"direction":"right","queue":["red"]},
            {"kind":"goal","x":3,"y":3,"acceptedSides":["left"],"required":["red"]}
        ]
    }"#;
    let solution_json = r#"{
        "schemaVersion": 1,
        "puzzleId": "wire:test",
        "tracks": [
            {"x":2,"y":3,"segments":[["left","right"]],"active":0}
        ]
    }"#;

    let puzzle: Puzzle = serde_json::from_str(puzzle_json).unwrap();
    let solution: Solution = serde_json::from_str(solution_json).unwrap();
    assert_eq!(
        run_solution(&puzzle, &solution, 8).status,
        RunStatus::Solved
    );

    let response: serde_json::Value =
        serde_json::from_str(&run_solution_json(puzzle_json, solution_json, 8)).unwrap();
    assert_eq!(response["status"], "solved");
    assert_eq!(response["trackCount"], 1);
    assert_eq!(response["doubleTrackCount"], 0);
    assert!(response["events"].is_array());
}

#[test]
fn splitter_wire_json_uses_the_schema_input_side_name() {
    let piece: Piece =
        serde_json::from_str(r#"{"kind":"splitter","x":3,"y":4,"inputSide":"bottom"}"#).unwrap();
    assert_eq!(
        piece,
        Piece::Splitter {
            x: 3,
            y: 4,
            input: Side::Bottom,
        }
    );

    let encoded = serde_json::to_value(piece).unwrap();
    assert_eq!(encoded["inputSide"], "bottom");
    assert!(encoded.get("input").is_none());
}

#[test]
fn track_segments_are_programmatically_canonicalized() {
    let segment = TrackSegment::new(Side::Top, Side::Left);

    assert_eq!(segment.first(), Side::Left);
    assert_eq!(segment.second(), Side::Top);
    assert_eq!(
        serde_json::to_string(&segment).unwrap(),
        r#"["left","top"]"#
    );
}

#[test]
fn canonical_track_segment_json_round_trips() {
    let segment: TrackSegment = serde_json::from_str(r#"["left","bottom"]"#).unwrap();

    assert_eq!(segment, TrackSegment::new(Side::Left, Side::Bottom));
    assert_eq!(
        serde_json::to_string(&segment).unwrap(),
        r#"["left","bottom"]"#
    );
}

#[test]
fn noncanonical_track_segment_json_is_rejected() {
    let reversed = serde_json::from_str::<TrackSegment>(r#"["top","left"]"#)
        .unwrap_err()
        .to_string();
    let degenerate = serde_json::from_str::<TrackSegment>(r#"["top","top"]"#)
        .unwrap_err()
        .to_string();

    assert!(reversed.contains("not in canonical order"));
    assert!(degenerate.contains("endpoints must differ"));
}

#[test]
fn older_run_event_json_without_replay_fields_still_decodes() {
    let event: RunEvent =
        serde_json::from_str(r#"{"tick":4,"kind":"delivered","x":3,"y":1,"color":"red"}"#).unwrap();

    assert_eq!(event.kind, RunEventKind::Delivered);
    assert_eq!(event.train_id, None);
    assert_eq!(event.from_x, None);
    assert_eq!(event.to_x, None);
    assert_eq!(event.active, None);
}

#[test]
fn malformed_json_is_an_invalid_run_not_a_panic() {
    let response: serde_json::Value =
        serde_json::from_str(&run_solution_json("{", "{}", 8)).unwrap();

    assert_eq!(response["status"], "invalid");
    assert!(response["message"]
        .as_str()
        .unwrap()
        .starts_with("invalid puzzle JSON:"));
}
