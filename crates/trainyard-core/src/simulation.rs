use std::collections::{BTreeMap, BTreeSet, HashSet, VecDeque};

use crate::{
    mix_colors, Color, Piece, Puzzle, RunEvent, RunEventKind, RunResult, RunStatus, Side, Solution,
    SolutionMetrics, TrackCell, TrackSegment, BOARD_HEIGHT, BOARD_WIDTH, CLASSIC_RULESET,
    SCHEMA_VERSION,
};

type Coordinate = (u8, u8);

#[derive(Debug, Clone)]
enum FixedCell {
    Rock,
    Outlet { direction: Side },
    Goal { accepted_sides: Vec<Side> },
    Painter { segment: TrackSegment, color: Color },
    Splitter { input: Side },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Train {
    id: u64,
    x: u8,
    y: u8,
    incoming: Side,
    color: Color,
}

#[derive(Debug, Clone)]
struct MovingTrain {
    id: u64,
    color: Color,
    from: Coordinate,
    to: (i16, i16),
    incoming: Side,
}

struct Runtime {
    width: u8,
    height: u8,
    fixed: BTreeMap<Coordinate, FixedCell>,
    tracks: BTreeMap<Coordinate, TrackCell>,
    switches: BTreeMap<Coordinate, usize>,
    outlets: BTreeMap<Coordinate, VecDeque<Color>>,
    goals: BTreeMap<Coordinate, Vec<Color>>,
    trains: Vec<Train>,
    next_train_id: u64,
    events: Vec<RunEvent>,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct StateKey {
    trains: Vec<(u8, u8, Side, Color)>,
    outlets: Vec<(Coordinate, Vec<Color>)>,
    goals: Vec<(Coordinate, Vec<Color>)>,
    switches: Vec<(Coordinate, usize)>,
}

#[derive(Debug)]
struct Crash {
    coordinate: Option<Coordinate>,
    message: String,
}

impl Crash {
    fn at(coordinate: Coordinate, message: impl Into<String>) -> Self {
        Self {
            coordinate: Some(coordinate),
            message: message.into(),
        }
    }

    fn outside(message: impl Into<String>) -> Self {
        Self {
            coordinate: None,
            message: message.into(),
        }
    }
}

/// Runs a puzzle deterministically for at most `max_ticks` logical ticks.
///
/// No clocks, random numbers, renderer state, or platform APIs participate in
/// the transition function. Identical inputs therefore produce byte-for-byte
/// equivalent results.
#[must_use]
pub fn run_solution(puzzle: &Puzzle, solution: &Solution, max_ticks: u32) -> RunResult {
    let metrics = solution.metrics();
    let mut runtime = match Runtime::new(puzzle, solution) {
        Ok(runtime) => runtime,
        Err(message) => return RunResult::invalid(message, metrics),
    };

    if runtime.is_solved() {
        return runtime.finish(RunStatus::Solved, 0, None, metrics);
    }

    if max_ticks == 0 {
        return runtime.finish(
            RunStatus::Incomplete,
            0,
            Some("maximum tick count reached".to_owned()),
            metrics,
        );
    }

    let mut seen = HashSet::new();
    seen.insert(runtime.state_key());

    for tick in 1..=max_ticks {
        let mut moving = match runtime.process_trains(tick) {
            Ok(moving) => moving,
            Err(crash) => return runtime.crashed(tick, crash, metrics),
        };

        runtime.emit_outlets(tick, &mut moving);
        runtime.resolve_head_on_collisions(tick, &mut moving);

        let moving = match runtime.reject_out_of_bounds(moving) {
            Ok(moving) => moving,
            Err(crash) => return runtime.crashed(tick, crash, metrics),
        };
        runtime.emit_movements(tick, &moving);
        let moving = runtime.resolve_merges(tick, moving);

        let mut arrived = Vec::with_capacity(moving.len());
        for moving_train in moving {
            match runtime.arrive(moving_train) {
                Ok(train) => arrived.push(train),
                Err(crash) => return runtime.crashed(tick, crash, metrics),
            }
        }
        arrived.sort();
        runtime.trains = arrived;

        if runtime.is_solved() {
            return runtime.finish(RunStatus::Solved, tick, None, metrics);
        }

        if !seen.insert(runtime.state_key()) {
            return runtime.finish(
                RunStatus::Loop,
                tick,
                Some("simulation state repeated".to_owned()),
                metrics,
            );
        }
    }

    runtime.finish(
        RunStatus::Incomplete,
        max_ticks,
        Some("maximum tick count reached".to_owned()),
        metrics,
    )
}

impl Runtime {
    fn new(puzzle: &Puzzle, solution: &Solution) -> Result<Self, String> {
        validate_header(puzzle, solution)?;

        let mut fixed = BTreeMap::new();
        let mut outlets = BTreeMap::new();
        let mut goals = BTreeMap::new();
        let mut seen_piece_positions = BTreeSet::new();

        for piece in &puzzle.pieces {
            let coordinate = piece.position();
            validate_coordinate(coordinate, puzzle.width, puzzle.height, "piece")?;
            if !seen_piece_positions.insert(coordinate) {
                return Err(format!(
                    "multiple puzzle pieces occupy ({}, {})",
                    coordinate.0, coordinate.1
                ));
            }

            match piece {
                Piece::Rock { .. } => {
                    fixed.insert(coordinate, FixedCell::Rock);
                }
                Piece::Outlet {
                    direction, queue, ..
                } => {
                    fixed.insert(
                        coordinate,
                        FixedCell::Outlet {
                            direction: *direction,
                        },
                    );
                    outlets.insert(coordinate, queue.iter().copied().collect());
                }
                Piece::Goal {
                    accepted_sides,
                    required,
                    ..
                } => {
                    if has_duplicates(accepted_sides) {
                        return Err(format!(
                            "goal at ({}, {}) repeats an accepted side",
                            coordinate.0, coordinate.1
                        ));
                    }
                    fixed.insert(
                        coordinate,
                        FixedCell::Goal {
                            accepted_sides: accepted_sides.clone(),
                        },
                    );
                    goals.insert(coordinate, required.clone());
                }
                Piece::Painter { segment, color, .. } => {
                    if !segment.is_valid() {
                        return Err(format!(
                            "painter at ({}, {}) has a degenerate segment",
                            coordinate.0, coordinate.1
                        ));
                    }
                    fixed.insert(
                        coordinate,
                        FixedCell::Painter {
                            segment: *segment,
                            color: *color,
                        },
                    );
                }
                Piece::Splitter { input, .. } => {
                    fixed.insert(coordinate, FixedCell::Splitter { input: *input });
                }
            }
        }

        let mut tracks = BTreeMap::new();
        let mut switches = BTreeMap::new();
        for track in &solution.tracks {
            let coordinate = (track.x, track.y);
            validate_coordinate(coordinate, puzzle.width, puzzle.height, "track")?;
            if fixed.contains_key(&coordinate) {
                return Err(format!(
                    "track at ({}, {}) overlaps a fixed puzzle piece",
                    coordinate.0, coordinate.1
                ));
            }
            if tracks.contains_key(&coordinate) {
                return Err(format!(
                    "multiple track cells occupy ({}, {})",
                    coordinate.0, coordinate.1
                ));
            }
            if track.segments.is_empty() || track.segments.len() > 2 {
                return Err(format!(
                    "track at ({}, {}) must contain one or two segments",
                    coordinate.0, coordinate.1
                ));
            }
            if track.segments.iter().any(|segment| !segment.is_valid()) {
                return Err(format!(
                    "track at ({}, {}) contains a degenerate segment",
                    coordinate.0, coordinate.1
                ));
            }
            if track.segments.len() == 2 && same_segment(track.segments[0], track.segments[1]) {
                return Err(format!(
                    "track at ({}, {}) repeats the same segment",
                    coordinate.0, coordinate.1
                ));
            }
            if track.active >= track.segments.len() {
                return Err(format!(
                    "track at ({}, {}) has active index {} but only {} segment(s)",
                    coordinate.0,
                    coordinate.1,
                    track.active,
                    track.segments.len()
                ));
            }
            tracks.insert(coordinate, track.clone());
            switches.insert(coordinate, track.active);
        }

        Ok(Self {
            width: puzzle.width,
            height: puzzle.height,
            fixed,
            tracks,
            switches,
            outlets,
            goals,
            trains: Vec::new(),
            next_train_id: 1,
            events: Vec::new(),
        })
    }

    fn process_trains(&mut self, tick: u32) -> Result<Vec<MovingTrain>, Crash> {
        let mut trains = std::mem::take(&mut self.trains);
        trains.sort();
        self.resolve_center_collisions(tick, &mut trains);

        let mut moving = Vec::new();
        let mut departures: BTreeMap<Coordinate, usize> = BTreeMap::new();

        for train in trains {
            let coordinate = (train.x, train.y);
            if let Some(fixed) = self.fixed.get(&coordinate).cloned() {
                match fixed {
                    FixedCell::Rock | FixedCell::Outlet { .. } => {
                        return Err(Crash::at(
                            coordinate,
                            "train entered a non-traversable fixed piece",
                        ));
                    }
                    FixedCell::Goal { accepted_sides } => {
                        if !accepted_sides.contains(&train.incoming) {
                            return Err(Crash::at(
                                coordinate,
                                format!(
                                    "goal does not accept trains from the {:?} side",
                                    train.incoming
                                ),
                            ));
                        }
                        let required = self.goals.get_mut(&coordinate).expect("goal state");
                        let Some(index) = required.iter().position(|color| *color == train.color)
                        else {
                            return Err(Crash::at(
                                coordinate,
                                format!("goal does not require a {:?} train", train.color),
                            ));
                        };
                        required.remove(index);
                        let mut event =
                            RunEvent::at(tick, RunEventKind::Delivered, train.x, train.y);
                        event.train_id = Some(train.id);
                        event.color = Some(train.color);
                        self.events.push(event);
                    }
                    FixedCell::Painter { segment, color } => {
                        let Some(exit) = segment.other(train.incoming) else {
                            return Err(Crash::at(
                                coordinate,
                                "train entered a painter from a disconnected side",
                            ));
                        };
                        let mut event = RunEvent::at(tick, RunEventKind::Painted, train.x, train.y);
                        event.train_id = Some(train.id);
                        event.colors = vec![train.color, color];
                        event.color = Some(color);
                        self.events.push(event);
                        moving.push(plan_move(train.id, color, coordinate, exit));
                    }
                    FixedCell::Splitter { input } => {
                        if train.incoming != input {
                            return Err(Crash::at(
                                coordinate,
                                "train entered a splitter from its output side",
                            ));
                        }
                        let [(first_exit, first_color), (second_exit, second_color)] =
                            split_outputs(input, train.color);
                        let second_id = self.take_train_id();
                        moving.push(plan_move(train.id, first_color, coordinate, first_exit));
                        moving.push(plan_move(second_id, second_color, coordinate, second_exit));
                        let mut event = RunEvent::at(tick, RunEventKind::Split, train.x, train.y);
                        event.train_id = Some(train.id);
                        event.train_ids = vec![train.id, second_id];
                        event.colors = vec![first_color, second_color];
                        self.events.push(event);
                    }
                }
                continue;
            }

            let Some(track) = self.tracks.get(&coordinate) else {
                return Err(Crash::at(coordinate, "train entered a cell without track"));
            };
            let active = self.switches[&coordinate];
            let Some((_, exit)) = choose_segment(track, active, train.incoming) else {
                return Err(Crash::at(
                    coordinate,
                    "train entered a track from a disconnected side",
                ));
            };
            moving.push(plan_move(train.id, train.color, coordinate, exit));
            if track.is_switch() {
                *departures.entry(coordinate).or_default() += 1;
            }
        }

        for (coordinate, count) in departures {
            if count % 2 == 0 {
                continue;
            }
            let track = &self.tracks[&coordinate];
            let active = self.switches.get_mut(&coordinate).expect("switch state");
            *active = (*active + 1) % track.segments.len();
            let mut event = RunEvent::at(
                tick,
                RunEventKind::SwitchChanged,
                coordinate.0,
                coordinate.1,
            );
            event.active = Some(*active);
            event.message = Some(format!("active segment is now {}", *active));
            self.events.push(event);
        }

        Ok(moving)
    }

    fn resolve_center_collisions(&mut self, tick: u32, trains: &mut [Train]) {
        let mut by_coordinate: BTreeMap<Coordinate, Vec<usize>> = BTreeMap::new();
        for (index, train) in trains.iter().enumerate() {
            by_coordinate
                .entry((train.x, train.y))
                .or_default()
                .push(index);
        }

        for (coordinate, indices) in by_coordinate {
            if indices.len() < 2 {
                continue;
            }
            let Some(track) = self.tracks.get(&coordinate) else {
                continue;
            };
            let active = self.switches[&coordinate];
            let paths: Vec<Option<TrackSegment>> = indices
                .iter()
                .map(|index| {
                    choose_segment(track, active, trains[*index].incoming)
                        .map(|(segment_index, _)| track.segments[segment_index])
                })
                .collect();

            let mut groups = DisjointSet::new(indices.len());
            for left in 0..indices.len() {
                for right in (left + 1)..indices.len() {
                    if let (Some(left_path), Some(right_path)) = (paths[left], paths[right]) {
                        if paths_collide(left_path, right_path) {
                            groups.union(left, right);
                        }
                    }
                }
            }

            for component in groups.components() {
                if component.len() < 2 {
                    continue;
                }
                let colors: Vec<Color> = component
                    .iter()
                    .map(|local_index| trains[indices[*local_index]].color)
                    .collect();
                let result = mix_many(&colors);
                for local_index in component {
                    trains[indices[local_index]].color = result;
                }
                let mut event = RunEvent::at(tick, RunEventKind::Mixed, coordinate.0, coordinate.1);
                event.colors = colors;
                event.color = Some(result);
                event.message = Some("center collision".to_owned());
                self.events.push(event);
            }
        }
    }

    fn emit_outlets(&mut self, tick: u32, moving: &mut Vec<MovingTrain>) {
        let coordinates: Vec<Coordinate> = self.outlets.keys().copied().collect();
        for coordinate in coordinates {
            let color = self
                .outlets
                .get_mut(&coordinate)
                .and_then(VecDeque::pop_front);
            let Some(color) = color else {
                continue;
            };
            let direction = match self.fixed.get(&coordinate) {
                Some(FixedCell::Outlet { direction }) => *direction,
                _ => unreachable!("outlet state and fixed board diverged"),
            };
            let id = self.take_train_id();
            moving.push(plan_move(id, color, coordinate, direction));
            let mut event = RunEvent::at(tick, RunEventKind::Emitted, coordinate.0, coordinate.1);
            event.train_id = Some(id);
            event.color = Some(color);
            self.events.push(event);
        }
    }

    fn emit_movements(&mut self, tick: u32, moving: &[MovingTrain]) {
        self.events.extend(moving.iter().map(|train| {
            RunEvent::moved(
                tick,
                train.id,
                train.color,
                train.from,
                (train.to.0 as u8, train.to.1 as u8),
            )
        }));
    }

    fn resolve_head_on_collisions(&mut self, tick: u32, moving: &mut [MovingTrain]) {
        let mut groups = DisjointSet::new(moving.len());
        for left in 0..moving.len() {
            for right in (left + 1)..moving.len() {
                if is_reverse_move(&moving[left], &moving[right]) {
                    groups.union(left, right);
                }
            }
        }

        for component in groups.components() {
            if component.len() < 2 {
                continue;
            }
            let colors: Vec<Color> = component.iter().map(|index| moving[*index].color).collect();
            let result = mix_many(&colors);
            for index in &component {
                moving[*index].color = result;
            }
            let first = &moving[component[0]];
            let mut event = RunEvent::at(tick, RunEventKind::Mixed, first.from.0, first.from.1);
            event.colors = colors;
            event.color = Some(result);
            event.message = Some("head-on border collision".to_owned());
            self.events.push(event);
        }
    }

    fn reject_out_of_bounds(&self, moving: Vec<MovingTrain>) -> Result<Vec<MovingTrain>, Crash> {
        for train in &moving {
            if train.to.0 < 0
                || train.to.1 < 0
                || train.to.0 >= i16::from(self.width)
                || train.to.1 >= i16::from(self.height)
            {
                return Err(Crash::outside(format!(
                    "train left the board from ({}, {})",
                    train.from.0, train.from.1
                )));
            }
        }
        Ok(moving)
    }

    fn resolve_merges(&mut self, tick: u32, moving: Vec<MovingTrain>) -> Vec<MovingTrain> {
        let mut groups: BTreeMap<(i16, i16, Side), Vec<MovingTrain>> = BTreeMap::new();
        for train in moving {
            groups
                .entry((train.to.0, train.to.1, train.incoming))
                .or_default()
                .push(train);
        }

        let mut merged = Vec::new();
        for ((x, y, _), mut group) in groups {
            group.sort_by_key(|train| train.id);
            if group.len() == 1 {
                merged.push(group.remove(0));
                continue;
            }
            let colors: Vec<Color> = group.iter().map(|train| train.color).collect();
            let train_ids: Vec<u64> = group.iter().map(|train| train.id).collect();
            let result = mix_many(&colors);
            let mut first = group.remove(0);
            first.color = result;
            let survivor_id = first.id;
            merged.push(first);

            let mut event = RunEvent::at(tick, RunEventKind::Mixed, x as u8, y as u8);
            event.train_id = Some(survivor_id);
            event.train_ids = train_ids;
            event.colors = colors;
            event.color = Some(result);
            event.message = Some("trains merged".to_owned());
            self.events.push(event);
        }
        merged
    }

    fn arrive(&self, moving: MovingTrain) -> Result<Train, Crash> {
        let coordinate = (moving.to.0 as u8, moving.to.1 as u8);
        let connected = match self.fixed.get(&coordinate) {
            Some(FixedCell::Rock | FixedCell::Outlet { .. }) => false,
            Some(FixedCell::Goal { accepted_sides }) => accepted_sides.contains(&moving.incoming),
            Some(FixedCell::Painter { segment, .. }) => segment.contains(moving.incoming),
            Some(FixedCell::Splitter { input }) => *input == moving.incoming,
            None => self.tracks.get(&coordinate).is_some_and(|track| {
                track
                    .segments
                    .iter()
                    .any(|segment| segment.contains(moving.incoming))
            }),
        };

        if !connected {
            return Err(Crash::at(
                coordinate,
                "train arrived at a disconnected or blocked cell",
            ));
        }

        Ok(Train {
            id: moving.id,
            x: coordinate.0,
            y: coordinate.1,
            incoming: moving.incoming,
            color: moving.color,
        })
    }

    fn state_key(&self) -> StateKey {
        let mut trains: Vec<_> = self
            .trains
            .iter()
            .map(|train| (train.x, train.y, train.incoming, train.color))
            .collect();
        trains.sort();

        StateKey {
            trains,
            outlets: self
                .outlets
                .iter()
                .map(|(coordinate, queue)| (*coordinate, queue.iter().copied().collect()))
                .collect(),
            goals: self
                .goals
                .iter()
                .map(|(coordinate, colors)| (*coordinate, colors.clone()))
                .collect(),
            switches: self
                .switches
                .iter()
                .map(|(coordinate, active)| (*coordinate, *active))
                .collect(),
        }
    }

    fn is_solved(&self) -> bool {
        self.trains.is_empty()
            && self.outlets.values().all(VecDeque::is_empty)
            && self.goals.values().all(Vec::is_empty)
    }

    fn take_train_id(&mut self) -> u64 {
        let id = self.next_train_id;
        self.next_train_id += 1;
        id
    }

    fn crashed(self, tick: u32, crash: Crash, metrics: SolutionMetrics) -> RunResult {
        let mut runtime = self;
        let mut event = match crash.coordinate {
            Some((x, y)) => RunEvent::at(tick, RunEventKind::Crash, x, y),
            None => RunEvent {
                tick,
                kind: RunEventKind::Crash,
                train_id: None,
                train_ids: Vec::new(),
                x: None,
                y: None,
                from_x: None,
                from_y: None,
                to_x: None,
                to_y: None,
                color: None,
                colors: Vec::new(),
                active: None,
                message: None,
            },
        };
        event.message = Some(crash.message.clone());
        runtime.events.push(event);
        runtime.finish(RunStatus::Crashed, tick, Some(crash.message), metrics)
    }

    fn finish(
        self,
        status: RunStatus,
        ticks: u32,
        message: Option<String>,
        metrics: SolutionMetrics,
    ) -> RunResult {
        RunResult {
            status,
            ticks,
            track_count: metrics.track_count,
            double_track_count: metrics.double_track_count,
            message,
            events: self.events,
        }
    }
}

fn validate_header(puzzle: &Puzzle, solution: &Solution) -> Result<(), String> {
    if puzzle.schema_version != SCHEMA_VERSION {
        return Err(format!(
            "unsupported puzzle schemaVersion {}; expected {SCHEMA_VERSION}",
            puzzle.schema_version
        ));
    }
    if solution.schema_version != SCHEMA_VERSION {
        return Err(format!(
            "unsupported solution schemaVersion {}; expected {SCHEMA_VERSION}",
            solution.schema_version
        ));
    }
    if puzzle.ruleset != CLASSIC_RULESET {
        return Err(format!(
            "unsupported ruleset `{}`; expected `{CLASSIC_RULESET}`",
            puzzle.ruleset
        ));
    }
    if puzzle.width != BOARD_WIDTH || puzzle.height != BOARD_HEIGHT {
        return Err(format!(
            "classic@1 boards must be {BOARD_WIDTH}x{BOARD_HEIGHT}; found {}x{}",
            puzzle.width, puzzle.height
        ));
    }
    if solution.puzzle_id != puzzle.id {
        return Err(format!(
            "solution puzzleId `{}` does not match puzzle id `{}`",
            solution.puzzle_id, puzzle.id
        ));
    }
    Ok(())
}

fn validate_coordinate(
    (x, y): Coordinate,
    width: u8,
    height: u8,
    label: &str,
) -> Result<(), String> {
    if x >= width || y >= height {
        Err(format!(
            "{label} coordinate ({x}, {y}) is outside the {width}x{height} board"
        ))
    } else {
        Ok(())
    }
}

fn has_duplicates<T: Ord + Copy>(values: &[T]) -> bool {
    let mut seen = BTreeSet::new();
    values.iter().any(|value| !seen.insert(*value))
}

fn choose_segment(track: &TrackCell, active: usize, incoming: Side) -> Option<(usize, Side)> {
    let mut indices: Vec<usize> = (0..track.segments.len()).collect();
    indices.rotate_left(active);
    indices.into_iter().find_map(|index| {
        track.segments[index]
            .other(incoming)
            .map(|exit| (index, exit))
    })
}

fn plan_move(id: u64, color: Color, from: Coordinate, exit: Side) -> MovingTrain {
    let (delta_x, delta_y) = exit.delta();
    MovingTrain {
        id,
        color,
        from,
        to: (
            i16::from(from.0) + i16::from(delta_x),
            i16::from(from.1) + i16::from(delta_y),
        ),
        incoming: exit.opposite(),
    }
}

fn is_reverse_move(left: &MovingTrain, right: &MovingTrain) -> bool {
    left.to == (i16::from(right.from.0), i16::from(right.from.1))
        && right.to == (i16::from(left.from.0), i16::from(left.from.1))
}

fn same_segment(left: TrackSegment, right: TrackSegment) -> bool {
    left == right || (left.first() == right.second() && left.second() == right.first())
}

fn paths_collide(left: TrackSegment, right: TrackSegment) -> bool {
    same_segment(left, right)
        || (left.is_straight()
            && right.is_straight()
            && !left.contains(right.first())
            && !left.contains(right.second()))
}

fn mix_many(colors: &[Color]) -> Color {
    match colors {
        [] => Color::Brown,
        [only] => *only,
        [left, right] => mix_colors(*left, *right),
        _ => Color::Brown,
    }
}

fn split_outputs(input: Side, color: Color) -> [(Side, Color); 2] {
    #[derive(Clone, Copy)]
    enum Component {
        Blue,
        Red,
    }

    let (blue_color, red_color) = match color {
        Color::Orange => (Color::Yellow, Color::Red),
        Color::Green => (Color::Blue, Color::Yellow),
        Color::Purple => (Color::Blue, Color::Red),
        Color::Brown => (Color::Brown, Color::Brown),
        primary => (primary, primary),
    };
    let color_for = |component| match component {
        Component::Blue => blue_color,
        Component::Red => red_color,
    };

    let outputs = match input {
        Side::Bottom => [(Side::Left, Component::Blue), (Side::Right, Component::Red)],
        Side::Top => [(Side::Right, Component::Blue), (Side::Left, Component::Red)],
        Side::Left => [(Side::Bottom, Component::Red), (Side::Top, Component::Blue)],
        Side::Right => [(Side::Top, Component::Red), (Side::Bottom, Component::Blue)],
    };

    [
        (outputs[0].0, color_for(outputs[0].1)),
        (outputs[1].0, color_for(outputs[1].1)),
    ]
}

struct DisjointSet {
    parents: Vec<usize>,
}

impl DisjointSet {
    fn new(length: usize) -> Self {
        Self {
            parents: (0..length).collect(),
        }
    }

    fn root(&mut self, index: usize) -> usize {
        if self.parents[index] != index {
            self.parents[index] = self.root(self.parents[index]);
        }
        self.parents[index]
    }

    fn union(&mut self, left: usize, right: usize) {
        let left_root = self.root(left);
        let right_root = self.root(right);
        if left_root != right_root {
            self.parents[right_root] = left_root;
        }
    }

    fn components(mut self) -> Vec<Vec<usize>> {
        let mut components: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        for index in 0..self.parents.len() {
            let root = self.root(index);
            components.entry(root).or_default().push(index);
        }
        components.into_values().collect()
    }
}
