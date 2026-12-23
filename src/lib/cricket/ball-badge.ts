import type { BallEvent } from "./types";

export function getBallBadge(ball: BallEvent): {
  label: string;
  classes: string;
} {
  if (ball.isWicket) {
    return {
      label: "W",
      classes: "bg-red-600 text-white border-red-600",
    };
  }
  if (ball.extrasType === "wide") {
    return {
      label: ball.totalRuns > 1 ? `${ball.totalRuns}WD` : "WD",
      classes: "bg-amber-100 text-amber-900 border-amber-300",
    };
  }
  if (ball.extrasType === "noball") {
    return {
      label: ball.totalRuns > 1 ? `${ball.totalRuns}NB` : "NB",
      classes: "bg-amber-100 text-amber-900 border-amber-300",
    };
  }
  if (ball.runsBat === 6) {
    return {
      label: "6",
      classes: "bg-blue-700 text-white border-blue-700",
    };
  }
  if (ball.runsBat === 4) {
    return {
      label: "4",
      classes: "bg-[#007a5e] text-white border-[#007a5e]",
    };
  }
  if (ball.totalRuns === 0) {
    return {
      label: "0",
      classes: "bg-gray-100 text-gray-700 border-gray-300",
    };
  }
  return {
    label: String(ball.totalRuns),
    classes: "bg-gray-200 text-gray-900 border-gray-300",
  };
}
