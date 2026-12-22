import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import { WebSocketServer } from "ws";
import { getRepository } from "./src/lib/db";
import { loadEnvFiles } from "./src/lib/env";
import {
  startDemoSimulator,
  stopDemoSimulator,
} from "./src/lib/simulator/demo-runner";
import { ensurePostBallHooksRegistered } from "./src/lib/simulator/register-hooks";
import { getWsHub } from "./src/lib/ws/hub";

loadEnvFiles();

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 3000);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function main() {
  await app.prepare();
  const handleUpgrade = app.getUpgradeHandler();

  const repo = getRepository();
  await repo.ensureInitialized();

  ensurePostBallHooksRegistered();

  const hub = getWsHub();
  await hub.start();

  const wss = new WebSocketServer({ noServer: true });
  wss.on("connection", (ws, req) => {
    void hub.handleConnection(ws, req);
  });

  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url || "/", true);
    handle(req, res, parsedUrl);
  });

  server.on("upgrade", (req, socket, head) => {
    const { pathname } = parse(req.url || "/", true);
    if (pathname === "/ws") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } else if (dev) {
      void handleUpgrade(req, socket, head);
    } else {
      socket.destroy();
    }
  });

  startDemoSimulator();

  const shutdown = async () => {
    stopDemoSimulator();
    await hub.stop();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  server.listen(port, hostname, () => {
    console.log(`> Krikbuzz Live ready on http://${hostname}:${port}`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
