import webpush from "web-push";
import type { BallEvent, MatchInfo, MatchScorecard } from "@/lib/cricket/types";
import { getRepository } from "@/lib/db";

const globalForPush = globalThis as unknown as {
  __krikbuzzVapid?: { publicKey: string; privateKey: string };
};

export function getVapidKeys(): { publicKey: string; privateKey: string } {
  if (globalForPush.__krikbuzzVapid) {
    return globalForPush.__krikbuzzVapid;
  }

  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();

  if (pub && priv) {
    globalForPush.__krikbuzzVapid = { publicKey: pub, privateKey: priv };
  } else {
    globalForPush.__krikbuzzVapid = webpush.generateVAPIDKeys();
  }

  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@krikbuzz.live";
  webpush.setVapidDetails(
    subject,
    globalForPush.__krikbuzzVapid.publicKey,
    globalForPush.__krikbuzzVapid.privateKey
  );

  return globalForPush.__krikbuzzVapid;
}

export async function sendWicketPushNotifications(
  match: MatchInfo,
  ball: BallEvent,
  scorecard: MatchScorecard
): Promise<void> {
  if (!ball.isWicket) return;

  const repo = getRepository();
  const subscriptions = await repo.listPushSubscriptions();
  if (subscriptions.length === 0) return;

  getVapidKeys();

  const inn = scorecard.innings.find((i) => i.innings === ball.innings);
  const scoreStr = inn ? `${inn.runs}/${inn.wickets} (${inn.overs} ov)` : "";
  const payload = JSON.stringify({
    title: `WICKET! ${ball.battingTeam} ${scoreStr}`,
    body: `${ball.dismissedPlayer || ball.batsman} ${ball.wicketType || "out"} b ${ball.bowler}`,
    url: `/matches/${match.id}`,
    tag: `wicket-${match.id}-${ball.seq}`,
  });

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        );
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await repo.deletePushSubscription(sub.endpoint);
        } else {
          console.warn(
            "[Push] Notification delivery failed:",
            statusCode || (err as Error)?.message || err
          );
        }
      }
    })
  );
}
