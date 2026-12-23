/**
 * Custom Next.js server with Socket.io
 *
 * Wraps the standard Next.js server to attach a Socket.io instance
 * on the same HTTP port. All existing REST API routes continue to
 * work unchanged — Socket.io upgrades only on the /socket.io path.
 */

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
const MAX_WATCHED = 100;

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = parseInt(process.env.PORT || "3001", 10);

async function start() {
  const { createServer } = await import("node:http");
  const { parse } = await import("node:url");
  const { default: next } = await import("next");
  const { Server: SocketIO } = await import("socket.io");
  const { default: jwt } = await import("jsonwebtoken");
  const { bindSessionRooms } = await import("./session-room.js");
  const crypto = await import("node:crypto");

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const httpServer = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const io = new SocketIO(httpServer, {
    path: "/socket.io",
    cors: {
      origin: [
        process.env.FRONTEND_URL || "https://open-triage.vercel.app",
        ...(process.env.EXTRA_FRONTEND_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean),
        ...(dev ? ["http://localhost:5173", "http://localhost:3000"] : []),
      ],
      methods: ["GET", "POST"],
      credentials: true,
    },
    // Prefer websocket, fall back to polling for restrictive networks
    transports: ["websocket", "polling"],
  });

  // Store globally so API routes can access it
  globalThis.__socketIO = io;

  io.use((socket, next) => {
    try {
      const claims = jwt.verify(socket.handshake.auth?.token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
      if (typeof claims.user_id !== "string" || !claims.user_id || !Number.isSafeInteger(claims.exp)) {
        return next(new Error("Sign in required"));
      }
      socket.data.userId = claims.user_id;
      socket.data.expiresAt = claims.exp * 1000;
      return next();
    } catch {
      return next(new Error("Sign in required"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId;
    socket.emit("live_status", { live: true });
    // A 30-day token exceeds the maximum single setTimeout interval.
    let timer;
    function checkExpiry() {
      const remaining = socket.data.expiresAt - Date.now();
      if (remaining <= 0) return socket.disconnect(true);
      timer = setTimeout(checkExpiry, Math.min(remaining, 86400000));
    }
    checkExpiry();
    socket.once("disconnect", () => clearTimeout(timer));
    bindSessionRooms(socket, userId);

    let watched = new Set();
    socket.on("watch_repos", (repos) => {
      if (!userId || !Array.isArray(repos)) return;
      const next = new Set(
        repos.filter((r) => typeof r === "string" && REPO_RE.test(r)).slice(0, MAX_WATCHED).map((r) => `repo:${r.toLowerCase()}`),
      );
      for (const room of watched) if (!next.has(room)) socket.leave(room);
      for (const room of next) if (!watched.has(room)) socket.join(room);
      watched = next;
    });

    socket.on("disconnect", (reason) => {
      console.log(`[Socket.io] Client disconnected: ${socket.id} (${reason})`);
    });
  });

  // Opportunities: ask the app to sync once a day. The route itself skips if
  // it already ran in the last 24h, so checking hourly is cheap and survives sleep.
  const syncOpportunities = () => {
    if (!process.env.JWT_SECRET) return;
    const key = crypto.createHash("sha256").update(`opportunities-sync:${process.env.JWT_SECRET}`).digest("hex");
    fetch(`http://127.0.0.1:${port}/api/internal/opportunities/sync`, { method: "POST", headers: { "x-internal-key": key } })
      .catch((e) => console.warn("[opportunities] could not trigger sync:", e.message));
  };
  setTimeout(syncOpportunities, 30_000);
  setInterval(syncOpportunities, 60 * 60 * 1000).unref();

  httpServer.listen(port, hostname, () => {
    console.log(`> Server ready on http://${hostname}:${port}`);
    console.log(`> Socket.io attached on the same port`);
  });
}

start();
