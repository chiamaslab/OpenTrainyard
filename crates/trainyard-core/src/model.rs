use serde::{de::Error as _, Deserialize, Deserializer, Serialize};

pub const BOARD_WIDTH: u8 = 7;
pub const BOARD_HEIGHT: u8 = 7;
pub const SCHEMA_VERSION: u32 = 1;
pub const CLASSIC_RULESET: &str = "classic@1";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Top,
    Bottom,
    Left,
    Right,
}

impl Side {
    #[must_use]
    pub const fn opposite(self) -> Self {
        match self {
            Self::Top => Self::Bottom,
            Self::Bottom => Self::Top,
            Self::Left => Self::Right,
            Self::Right => Self::Left,
        }
    }

    #[must_use]
    pub const fn delta(self) -> (i8, i8) {
        match self {
            Self::Top => (0, -1),
            Self::Bottom => (0, 1),
            Self::Left => (-1, 0),
            Self::Right => (1, 0),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Color {
    Red,
    Blue,
    Yellow,
    Orange,
    Green,
    Purple,
    Brown,
}

#[must_use]
pub fn mix_colors(left: Color, right: Color) -> Color {
    use Color::{Blue, Brown, Green, Orange, Purple, Red, Yellow};

    match (left, right) {
        (Red, Yellow) | (Yellow, Red) => Orange,
        (Red, Blue) | (Blue, Red) => Purple,
        (Yellow, Blue) | (Blue, Yellow) => Green,
        (a, b) if a == b => a,
        _ => Brown,
    }
}

/// A connection between two sides of a board cell.
///
/// Its JSON representation is a two-element array, for example
/// `["left", "right"]`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct TrackSegment([Side; 2]);

impl TrackSegment {
    /// Creates a segment in canonical JSON endpoint order.
    ///
    /// # Panics
    ///
    /// Panics if both endpoints are the same side.
    #[must_use]
    pub const fn new(first: Side, second: Side) -> Self {
        let first_rank = schema_side_rank(first);
        let second_rank = schema_side_rank(second);
        assert!(
            first_rank != second_rank,
            "track segment endpoints must differ"
        );

        if first_rank < second_rank {
            Self([first, second])
        } else {
            Self([second, first])
        }
    }

    #[must_use]
    pub const fn first(self) -> Side {
        self.0[0]
    }

    #[must_use]
    pub const fn second(self) -> Side {
        self.0[1]
    }

    #[must_use]
    pub fn contains(self, side: Side) -> bool {
        self.first() == side || self.second() == side
    }

    #[must_use]
    pub fn other(self, side: Side) -> Option<Side> {
        if self.first() == side {
            Some(self.second())
        } else if self.second() == side {
            Some(self.first())
        } else {
            None
        }
    }

    #[must_use]
    pub fn is_straight(self) -> bool {
        self.first().opposite() == self.second()
    }

    #[must_use]
    pub fn is_valid(self) -> bool {
        self.first() != self.second()
    }
}

impl<'de> Deserialize<'de> for TrackSegment {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let [first, second] = <[Side; 2]>::deserialize(deserializer)?;
        let first_rank = schema_side_rank(first);
        let second_rank = schema_side_rank(second);

        if first_rank == second_rank {
            return Err(D::Error::custom("track segment endpoints must differ"));
        }
        if first_rank > second_rank {
            return Err(D::Error::custom(
                "track segment endpoints are not in canonical order",
            ));
        }

        Ok(Self([first, second]))
    }
}

const fn schema_side_rank(side: Side) -> u8 {
    match side {
        Side::Left => 0,
        Side::Top => 1,
        Side::Bottom => 2,
        Side::Right => 3,
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum Piece {
    Rock {
        x: u8,
        y: u8,
    },
    Outlet {
        x: u8,
        y: u8,
        direction: Side,
        queue: Vec<Color>,
    },
    Goal {
        x: u8,
        y: u8,
        accepted_sides: Vec<Side>,
        required: Vec<Color>,
    },
    Painter {
        x: u8,
        y: u8,
        segment: TrackSegment,
        color: Color,
    },
    Splitter {
        x: u8,
        y: u8,
        #[serde(rename = "inputSide")]
        input: Side,
    },
}

impl Piece {
    #[must_use]
    pub fn position(&self) -> (u8, u8) {
        match self {
            Self::Rock { x, y }
            | Self::Outlet { x, y, .. }
            | Self::Goal { x, y, .. }
            | Self::Painter { x, y, .. }
            | Self::Splitter { x, y, .. } => (*x, *y),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Puzzle {
    pub schema_version: u32,
    pub id: String,
    pub ruleset: String,
    pub width: u8,
    pub height: u8,
    #[serde(default)]
    pub pieces: Vec<Piece>,
}

impl Puzzle {
    #[must_use]
    pub fn classic(id: impl Into<String>, pieces: Vec<Piece>) -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            id: id.into(),
            ruleset: CLASSIC_RULESET.to_owned(),
            width: BOARD_WIDTH,
            height: BOARD_HEIGHT,
            pieces,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackCell {
    pub x: u8,
    pub y: u8,
    pub segments: Vec<TrackSegment>,
    #[serde(default)]
    pub active: usize,
}

impl TrackCell {
    #[must_use]
    pub fn single(x: u8, y: u8, segment: TrackSegment) -> Self {
        Self {
            x,
            y,
            segments: vec![segment],
            active: 0,
        }
    }

    #[must_use]
    pub fn double(x: u8, y: u8, first: TrackSegment, second: TrackSegment, active: usize) -> Self {
        Self {
            x,
            y,
            segments: vec![first, second],
            active,
        }
    }

    /// Returns whether this cell is a three-way switch.
    ///
    /// A switch has two complete routes that share exactly one side. Double
    /// tracks whose routes share no sides are passive: either a perpendicular
    /// crossing or one of the two disjoint-corner pairings.
    #[must_use]
    pub fn is_switch(&self) -> bool {
        if self.segments.len() != 2 {
            return false;
        }
        let first = self.segments[0];
        let second = self.segments[1];
        first.contains(second.first()) ^ first.contains(second.second())
    }

    #[must_use]
    pub fn is_crossing(&self) -> bool {
        if self.segments.len() != 2 {
            return false;
        }
        let first = self.segments[0];
        let second = self.segments[1];
        first.is_straight()
            && second.is_straight()
            && !first.contains(second.first())
            && !first.contains(second.second())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SolutionMetrics {
    pub track_count: u32,
    pub double_track_count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Solution {
    pub schema_version: u32,
    pub puzzle_id: String,
    #[serde(default)]
    pub tracks: Vec<TrackCell>,
}

impl Solution {
    #[must_use]
    pub fn new(puzzle_id: impl Into<String>, tracks: Vec<TrackCell>) -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            puzzle_id: puzzle_id.into(),
            tracks,
        }
    }

    #[must_use]
    pub fn metrics(&self) -> SolutionMetrics {
        SolutionMetrics {
            track_count: self.tracks.len() as u32,
            double_track_count: self
                .tracks
                .iter()
                .filter(|cell| cell.segments.len() == 2)
                .count() as u32,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RunStatus {
    Solved,
    Crashed,
    Incomplete,
    Loop,
    Invalid,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RunEventKind {
    Emitted,
    Moved,
    Mixed,
    Painted,
    Split,
    Delivered,
    SwitchChanged,
    Crash,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunEvent {
    pub tick: u32,
    pub kind: RunEventKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub train_id: Option<u64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub train_ids: Vec<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub y: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_x: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_y: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to_x: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to_y: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<Color>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub colors: Vec<Color>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

impl RunEvent {
    #[must_use]
    pub fn at(tick: u32, kind: RunEventKind, x: u8, y: u8) -> Self {
        Self {
            tick,
            kind,
            train_id: None,
            train_ids: Vec::new(),
            x: Some(x),
            y: Some(y),
            from_x: None,
            from_y: None,
            to_x: None,
            to_y: None,
            color: None,
            colors: Vec::new(),
            active: None,
            message: None,
        }
    }

    #[must_use]
    pub fn moved(tick: u32, train_id: u64, color: Color, from: (u8, u8), to: (u8, u8)) -> Self {
        Self {
            tick,
            kind: RunEventKind::Moved,
            train_id: Some(train_id),
            train_ids: Vec::new(),
            x: None,
            y: None,
            from_x: Some(from.0),
            from_y: Some(from.1),
            to_x: Some(to.0),
            to_y: Some(to.1),
            color: Some(color),
            colors: Vec::new(),
            active: None,
            message: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunResult {
    pub status: RunStatus,
    pub ticks: u32,
    pub track_count: u32,
    pub double_track_count: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(default)]
    pub events: Vec<RunEvent>,
}

impl RunResult {
    #[must_use]
    pub fn invalid(message: impl Into<String>, metrics: SolutionMetrics) -> Self {
        Self {
            status: RunStatus::Invalid,
            ticks: 0,
            track_count: metrics.track_count,
            double_track_count: metrics.double_track_count,
            message: Some(message.into()),
            events: Vec::new(),
        }
    }
}
