import { generateAndPublishCommentary } from "@/lib/ai/commentary";
import { generateAndPublishInningsSummary } from "@/lib/ai/innings-summary";
import { sendWicketPushNotifications } from "@/lib/push";
import { registerPostBallHooks } from "./post-ball";

const globalForRegister = globalThis as unknown as {
  __krikbuzzHooksRegistered?: boolean;
};

export function ensurePostBallHooksRegistered(): void {
  if (globalForRegister.__krikbuzzHooksRegistered) return;
  globalForRegister.__krikbuzzHooksRegistered = true;

  registerPostBallHooks({
    onCommentary: async (ball, scorecard) => {
      await generateAndPublishCommentary(ball, scorecard);
    },
    onInningsComplete: async (match, innings, scorecard, balls) => {
      await generateAndPublishInningsSummary(match, innings, scorecard, balls);
    },
    onWicket: async (match, ball, scorecard) => {
      await sendWicketPushNotifications(match, ball, scorecard);
    },
  });
}
