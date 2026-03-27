import { Room, Client } from "colyseus";
import { GameState } from "../schema/GameState";
import { Card } from "../schema/Card";

interface MoveCardMessage {
  id: string;
  x: number;
  y: number;
}

export class GameRoom extends Room<GameState> {
  onCreate(_options: Record<string, unknown>) {
    this.setState(new GameState());

    // Seed one test card so the client has something to interact with immediately
    const testCard = new Card();
    testCard.id = "card_1";
    testCard.type = "basic";
    testCard.x = 100;
    testCard.y = 100;
    testCard.parentId = "";
    this.state.cards.set("card_1", testCard);

    // Listen for move_card messages from clients
    this.onMessage("move_card", (client: Client, data: MoveCardMessage) => {
      const card = this.state.cards.get(data.id);
      if (!card) {
        console.warn(`[GameRoom] move_card ignored — card '${data.id}' not found`);
        return;
      }
      // Server validates and applies the new position (authoritative update)
      card.x = data.x;
      card.y = data.y;
      console.log(`[GameRoom] Moved '${data.id}' to (${data.x}, ${data.y}) by ${client.sessionId}`);
    });

    console.log("[GameRoom] Room created, test card seeded at (100, 100)");
  }

  onJoin(client: Client) {
    console.log(`[GameRoom] ${client.sessionId} joined`);
  }

  onLeave(client: Client) {
    console.log(`[GameRoom] ${client.sessionId} left`);
  }

  onDispose() {
    console.log("[GameRoom] Room disposed");
  }
}
