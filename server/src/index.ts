import express from "express";
import cors from "cors";
import { Server } from "colyseus";
import { createServer } from "http";
import { GameRoom } from "./rooms/GameRoom";

const PORT = Number(process.env.PORT) || 2567;

const app = express();

app.use(cors({
  origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
  credentials: true,
}));

app.use(express.json());

// Health check endpoint
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

const httpServer = createServer(app);

const gameServer = new Server({ server: httpServer });

gameServer.define("game_room", GameRoom);

gameServer.listen(PORT).then(() => {
  console.log(`\n🃏  CardCraft Colyseus server running on ws://localhost:${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/health\n`);
});
