import express from "express";
import cors from "cors";
import { Server } from "colyseus";
import { createServer } from "http";
import path from "path";
import { GameRoom } from "./rooms/GameRoom";

const PORT = Number(process.env.PORT) || 2567;

const app = express();

app.use(cors({
  origin: ["http://localhost:3000", "http://127.0.0.1:3000"],
  credentials: true,
}));

app.use(express.json());

// Health check endpoint
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

// Serve compiled client files in production
app.use(express.static(path.join(__dirname, "../../client/dist")));

const httpServer = createServer(app);

const gameServer = new Server({ server: httpServer });

gameServer.define("game_room", GameRoom);

gameServer.listen(PORT).then(() => {
  console.log(`\n🃏  CardCraft Colyseus server running on ws://localhost:${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/health\n`);
});
