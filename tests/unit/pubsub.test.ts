import { describe, expect, it } from "vitest";
import { MatchPubSub } from "@/lib/ws/pubsub";

describe("MatchPubSub (G1 fan-out bus)", () => {
  it("delivers published match events to all subscribers in order", async () => {
    const bus = new MatchPubSub();
    await bus.init();

    const receivedA: string[] = [];
    const receivedB: string[] = [];

    const unsubA = bus.subscribe((matchId, payload) => {
      if (matchId === "demo") receivedA.push(payload);
    });
    const unsubB = bus.subscribe((matchId, payload) => {
      if (matchId === "demo") receivedB.push(payload);
    });

    await bus.publish("demo", { type: "ball", seq: 1 });
    await bus.publish("demo", { type: "ball", seq: 2 });

    expect(receivedA.map((s) => JSON.parse(s).seq)).toEqual([1, 2]);
    expect(receivedB.map((s) => JSON.parse(s).seq)).toEqual([1, 2]);

    unsubA();
    unsubB();
    await bus.close();
  });
});
