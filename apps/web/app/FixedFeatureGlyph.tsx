import type { CSSProperties } from "react";

import type {
  PainterPiece,
  Side,
  SplitterPiece,
} from "./engine";
import { TrackGlyph, trackSegmentClass } from "./TrackGlyph";

type FixedFeatureStyle = CSSProperties & {
  "--train-color"?: string;
  "--train-color-dark"?: string;
};

export type FixedFeatureGlyphProps = {
  piece: PainterPiece | SplitterPiece;
  style?: FixedFeatureStyle;
};

const OUTWARD_ARROWS: Record<Side, string> = {
  top: "↑",
  right: "→",
  bottom: "↓",
  left: "←",
};

const INWARD_ARROWS: Record<Side, string> = {
  top: "↓",
  right: "←",
  bottom: "↑",
  left: "→",
};

export function splitterOutputSides(inputSide: Side): [Side, Side] {
  return inputSide === "top" || inputSide === "bottom"
    ? ["left", "right"]
    : ["top", "bottom"];
}

export function FixedFeatureGlyph({
  piece,
  style,
}: FixedFeatureGlyphProps) {
  if (piece.kind === "painter") {
    const railClass = trackSegmentClass(piece.segment);

    return (
      <span
        className={`fixed-piece fixed-feature painter-feature painter-feature-${railClass}`}
        style={style}
        aria-hidden="true"
      >
        <TrackGlyph
          track={{ segments: [piece.segment], active: 0 }}
          className="feature-fixed-track painter-fixed-track"
        />
        <span className="painter-brush">
          <span className="painter-brush-handle" />
          <span className="painter-brush-ferrule" />
          <span className="painter-brush-bristles" />
          <span className="painter-brush-swipe" />
        </span>
        <span className="painter-caption">PAINT</span>
      </span>
    );
  }

  const outputSides = splitterOutputSides(piece.inputSide);

  return (
    <span
      className={`fixed-piece fixed-feature splitter-feature splitter-input-${piece.inputSide}`}
      aria-hidden="true"
    >
      {[piece.inputSide, ...outputSides].map((side) => (
        <TrackGlyph
          key={side}
          track={{ segments: [[side]], active: 0 }}
          className={`feature-fixed-track splitter-fixed-track splitter-track-${side}`}
        />
      ))}

      <span
        className={`splitter-port splitter-port-${piece.inputSide} splitter-input-port`}
      >
        {INWARD_ARROWS[piece.inputSide]}
      </span>
      {outputSides.map((side) => (
        <span
          key={side}
          className={`splitter-port splitter-port-${side} splitter-output-port`}
        >
          {OUTWARD_ARROWS[side]}
        </span>
      ))}

      <span className="splitter-hub">
        <span className="splitter-scissors-icon">{"\u2702\uFE0E"}</span>
      </span>
    </span>
  );
}
