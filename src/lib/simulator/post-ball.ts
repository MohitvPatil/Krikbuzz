import type { BallEvent, MatchInfo, MatchScorecard } from "@/lib/cricket/types";

export interface PostBallHooks {
  onCommentary?: (ball: BallEvent, scorecard: MatchScorecard) => Promise<void>;
  onInningsComplete?: (
    match: MatchInfo,
    innings: number,
    scorecard: MatchScorecard,
    balls: BallEvent[]
  ) => Promise<void>;
  onWicket?: (
    match: MatchInfo,
    ball: BallEvent,
    scorecard: MatchScorecard
  ) => Promise<void>;
}

const globalForHooks = globalThis as unknown as {
  __krikbuzzPostBallHooks?: PostBallHooks;
};

export function getPostBallHooks(): PostBallHooks {
  if (!globalForHooks.__krikbuzzPostBallHooks) {
    globalForHooks.__krikbuzzPostBallHooks = {};
  }
  return globalForHooks.__krikbuzzPostBallHooks;
}

export function registerPostBallHooks(hooks: PostBallHooks): void {
  Object.assign(getPostBallHooks(), hooks);
}
