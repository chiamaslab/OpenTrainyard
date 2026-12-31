import type { TrainColor } from "./engine";

export type GoalProgress = {
  complete: boolean;
  deliveredCount: number;
  received: boolean[];
  remaining: TrainColor[];
};

export function goalProgress(
  required: TrainColor[],
  arrivals: TrainColor[],
): GoalProgress {
  const received = required.map(() => false);

  for (const arrival of arrivals) {
    const match = required.findIndex(
      (color, index) => color === arrival && !received[index],
    );
    if (match >= 0) received[match] = true;
  }

  const remaining = required.filter((_color, index) => !received[index]);

  return {
    complete: remaining.length === 0,
    deliveredCount: received.filter(Boolean).length,
    received,
    remaining,
  };
}
