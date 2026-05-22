/**
 * ESP8266 Human Sensing — Custom Server
 * 
 * Combines Next.js HTTP handler with a WebSocket server on a single port.
 * Manages two client pools:
 *   - Sensors (ESP8266 devices sending RSSI telemetry)
 *   - Viewers (browser dashboards receiving live data)
 */

const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");
const { WebSocketServer } = require("ws");

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  // ── WebSocket Server ──────────────────────────────────────────────
  const wss = new WebSocketServer({ noServer: true });

  const viewers = new Set();
  const sensors = new Set();
  let lastSensorData = null;
  let packetCount = 0;

  wss.on("connection", (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const clientType = url.searchParams.get("type") || "viewer";

    if (clientType === "sensor") {
      sensors.add(ws);
      console.log(`[WS] Sensor connected (total: ${sensors.size})`);

      ws.on("message", (raw) => {
        try {
          const data = JSON.parse(raw.toString());
          packetCount++;
          if (packetCount % 10 === 1) {
            console.log(`[WS] Received packet #${packetCount} (RSSI: ${data.rssi || 'N/A'}, freeHeap: ${data.freeHeap || 'N/A'})`);
          }
          lastSensorData = {
            ...data,
            serverTimestamp: Date.now(),
            packetCount,
          };

          // Broadcast to all viewer clients
          const payload = JSON.stringify(lastSensorData);
          for (const viewer of viewers) {
            if (viewer.readyState === 1) {
              viewer.send(payload);
            }
          }
        } catch (e) {
          console.error("[WS] Invalid sensor packet:", e.message);
        }
      });

      ws.on("close", () => {
        sensors.delete(ws);
        console.log(`[WS] Sensor disconnected (total: ${sensors.size})`);
        // Notify viewers that sensor went offline
        const offlineMsg = JSON.stringify({ type: "sensor_offline" });
        for (const viewer of viewers) {
          if (viewer.readyState === 1) viewer.send(offlineMsg);
        }
      });
    } else {
      viewers.add(ws);
      console.log(`[WS] Viewer connected (total: ${viewers.size})`);

      // Send last known data immediately so UI isn't blank
      if (lastSensorData) {
        ws.send(JSON.stringify(lastSensorData));
      }

      // Send current sensor status
      ws.send(
        JSON.stringify({
          type: "status",
          sensorsOnline: sensors.size,
          totalPackets: packetCount,
        })
      );

      ws.on("close", () => {
        viewers.delete(ws);
        console.log(`[WS] Viewer disconnected (total: ${viewers.size})`);
      });
    }
  });

  // Handle HTTP → WebSocket upgrade on /ws path
  server.on("upgrade", (req, socket, head) => {
    const { pathname } = parse(req.url, true);
    if (pathname === "/ws") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  server.listen(port, hostname, () => {
    console.log(`\n╔══════════════════════════════════════════════════╗`);
    console.log(`║  ESP8266 Human Sensing Dashboard                 ║`);
    console.log(`║──────────────────────────────────────────────────║`);
    console.log(`║  Dashboard:  http://localhost:${port}               ║`);
    console.log(`║  WebSocket:  ws://localhost:${port}/ws              ║`);
    console.log(`║  Mode:       ${dev ? "Development" : "Production "}                      ║`);
    console.log(`╚══════════════════════════════════════════════════╝\n`);
  });
});
