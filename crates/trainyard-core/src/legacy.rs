use std::{error::Error, fmt};

use crate::{
    Color, Piece, Puzzle, Side, Solution, TrackCell, TrackSegment, BOARD_HEIGHT, BOARD_WIDTH,
};

const LEGACY_ID: &str = "legacy:anonymous";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LegacyGrid {
    pub puzzle: Puzzle,
    pub solution: Solution,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LegacyParseError {
    pub message: String,
}

impl LegacyParseError {
    fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
        }
    }
}

impl fmt::Display for LegacyParseError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl Error for LegacyParseError {}

/// Parses the repository's original seven-line textual board format.
///
/// The legacy representation is x-major: line index is `x`, token index is
/// `y`. This intentionally preserves the transpose performed by the original
/// `src/simulator.rs`.
pub fn parse_legacy_grid(input: &str) -> Result<LegacyGrid, LegacyParseError> {
    parse_legacy_grid_with_id(LEGACY_ID, input)
}

pub fn parse_legacy_grid_with_id(
    puzzle_id: &str,
    input: &str,
) -> Result<LegacyGrid, LegacyParseError> {
    let lines: Vec<&str> = input
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect();

    if lines.len() != BOARD_WIDTH as usize {
        return Err(LegacyParseError::new(format!(
            "legacy grid must contain exactly {BOARD_WIDTH} non-empty lines; found {}",
            lines.len()
        )));
    }

    let mut pieces = Vec::new();
    let mut tracks = Vec::new();

    for (x, line) in lines.iter().enumerate() {
        let tokens: Vec<&str> = line.split_whitespace().collect();
        if tokens.len() != BOARD_HEIGHT as usize {
            return Err(LegacyParseError::new(format!(
                "legacy line {} must contain exactly {BOARD_HEIGHT} cells; found {}",
                x + 1,
                tokens.len()
            )));
        }

        for (y, token) in tokens.iter().enumerate() {
            parse_token(token, x as u8, y as u8, &mut pieces, &mut tracks).map_err(|error| {
                LegacyParseError::new(format!(
                    "invalid legacy cell at line {}, token {} (`{token}`): {error}",
                    x + 1,
                    y + 1
                ))
            })?;
        }
    }

    Ok(LegacyGrid {
        puzzle: Puzzle::classic(puzzle_id, pieces),
        solution: Solution::new(puzzle_id, tracks),
    })
}

fn parse_token(
    token: &str,
    x: u8,
    y: u8,
    pieces: &mut Vec<Piece>,
    tracks: &mut Vec<TrackCell>,
) -> Result<(), String> {
    if token == "00" {
        return Ok(());
    }
    if token == "MM" {
        pieces.push(Piece::Rock { x, y });
        return Ok(());
    }

    let bytes = token.as_bytes();
    let first = *bytes
        .first()
        .ok_or_else(|| "cell token cannot be empty".to_owned())? as char;

    match first {
        'S' => {
            let (direction_text, colors_text) = split_legacy_payload(token)?;
            if direction_text.len() != 1 {
                return Err("outlet direction must be one character".to_owned());
            }
            pieces.push(Piece::Outlet {
                x,
                y,
                direction: parse_side_char(direction_text.chars().next().unwrap())?,
                queue: parse_colors(colors_text)?,
            });
        }
        'E' => {
            let (directions, colors_text) = split_legacy_payload(token)?;
            if directions.len() != 4
                || !directions
                    .chars()
                    .all(|character| matches!(character, '0' | '1'))
            {
                return Err("goal directions must be four binary digits".to_owned());
            }
            let side_order = [Side::Top, Side::Bottom, Side::Left, Side::Right];
            let accepted_sides = directions
                .chars()
                .zip(side_order)
                .filter_map(|(enabled, side)| (enabled == '1').then_some(side))
                .collect();
            pieces.push(Piece::Goal {
                x,
                y,
                accepted_sides,
                required: parse_colors(colors_text)?,
            });
        }
        'D' => {
            if token.len() != 2 {
                return Err("splitter must be D followed by one side digit".to_owned());
            }
            pieces.push(Piece::Splitter {
                x,
                y,
                input: parse_side_digit(bytes[1] as char)?,
            });
        }
        'b' | 'r' | 'y' | 'g' | 'o' | 'p' | 'z' => {
            if token.len() != 2 {
                return Err("painter must be a color letter and track digit".to_owned());
            }
            pieces.push(Piece::Painter {
                x,
                y,
                segment: parse_segment_digit(bytes[1] as char)?,
                color: parse_color(first)?,
            });
        }
        '0' => {
            if token.len() != 2 {
                return Err("single track must be 0 followed by a track digit".to_owned());
            }
            tracks.push(TrackCell::single(
                x,
                y,
                parse_segment_digit(bytes[1] as char)?,
            ));
        }
        '1'..='6' => {
            if token.len() != 2 {
                return Err("double track must contain two track digits".to_owned());
            }
            tracks.push(TrackCell::double(
                x,
                y,
                parse_segment_digit(first)?,
                parse_segment_digit(bytes[1] as char)?,
                0,
            ));
        }
        _ => return Err(format!("unknown legacy cell prefix `{first}`")),
    }

    Ok(())
}

fn split_legacy_payload(token: &str) -> Result<(&str, &str), String> {
    let (left, right) = token
        .split_once('_')
        .ok_or_else(|| "outlets and goals require an underscore separator".to_owned())?;
    Ok((&left[1..], right))
}

fn parse_side_char(character: char) -> Result<Side, String> {
    match character {
        't' => Ok(Side::Top),
        'b' => Ok(Side::Bottom),
        'l' => Ok(Side::Left),
        'r' => Ok(Side::Right),
        _ => Err(format!("unknown side character `{character}`")),
    }
}

fn parse_side_digit(character: char) -> Result<Side, String> {
    match character {
        '1' => Ok(Side::Top),
        '2' => Ok(Side::Bottom),
        '3' => Ok(Side::Left),
        '4' => Ok(Side::Right),
        _ => Err(format!("unknown side digit `{character}`")),
    }
}

fn parse_color(character: char) -> Result<Color, String> {
    match character {
        'r' => Ok(Color::Red),
        'b' => Ok(Color::Blue),
        'y' => Ok(Color::Yellow),
        'o' => Ok(Color::Orange),
        'g' => Ok(Color::Green),
        'p' => Ok(Color::Purple),
        'z' => Ok(Color::Brown),
        _ => Err(format!("unknown color character `{character}`")),
    }
}

fn parse_colors(input: &str) -> Result<Vec<Color>, String> {
    input.chars().map(parse_color).collect()
}

fn parse_segment_digit(character: char) -> Result<TrackSegment, String> {
    match character {
        '1' => Ok(TrackSegment::new(Side::Top, Side::Left)),
        '2' => Ok(TrackSegment::new(Side::Top, Side::Bottom)),
        '3' => Ok(TrackSegment::new(Side::Top, Side::Right)),
        '4' => Ok(TrackSegment::new(Side::Left, Side::Bottom)),
        '5' => Ok(TrackSegment::new(Side::Left, Side::Right)),
        '6' => Ok(TrackSegment::new(Side::Bottom, Side::Right)),
        _ => Err(format!("unknown track digit `{character}`")),
    }
}
