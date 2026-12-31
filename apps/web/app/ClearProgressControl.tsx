"use client";

import { useState } from "react";

type ClearProgressControlProps = {
  notice: string | null;
  onConfirm: () => void;
  ready: boolean;
};

export default function ClearProgressControl({
  notice,
  onConfirm,
  ready,
}: ClearProgressControlProps) {
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const toggleExpanded = () => {
    if (expanded) setConfirming(false);
    setExpanded(!expanded);
  };

  const dismissConfirmation = () => {
    window.requestAnimationFrame(() => setConfirming(false));
  };

  const confirm = () => {
    onConfirm();
    dismissConfirmation();
  };

  return (
    <div className="progress-tools">
      <button
        type="button"
        className="progress-tools-toggle"
        aria-controls="progress-tools-panel"
        aria-expanded={expanded}
        onClick={toggleExpanded}
      >
        Progress tools
      </button>
      <div id="progress-tools-panel" hidden={!expanded}>
        <p>
          Start over at Starter puzzle 1 and remove every saved track draft
          and completion. Train speed and an installed legacy pack are kept.
        </p>
        <button
          type="button"
          className="clear-progress-button"
          aria-controls="clear-progress-confirmation"
          aria-expanded={confirming}
          disabled={!ready}
          onClick={() => setConfirming(true)}
        >
          Clear all progress
        </button>
        <div
          id="clear-progress-confirmation"
          className="clear-progress-confirmation"
          role="group"
          aria-labelledby="clear-progress-title"
          aria-describedby="clear-progress-description"
          aria-live="polite"
          hidden={!confirming}
        >
          <strong id="clear-progress-title">Start over?</strong>
          <p id="clear-progress-description">
            This removes every saved track draft and completion, then returns
            to Starter puzzle 1. It cannot be undone.
          </p>
          <div className="clear-progress-actions">
            <button
              type="button"
              className="clear-progress-cancel"
              onClick={dismissConfirmation}
            >
              No, keep playing
            </button>
            <button
              type="button"
              className="clear-progress-confirm"
              onClick={confirm}
            >
              Yes, start over
            </button>
          </div>
        </div>
      </div>
      {notice && (
        <p className="home-notice" role="status" aria-live="polite">
          {notice}
        </p>
      )}
    </div>
  );
}
