import Phaser from "phaser";
import { Client, Room } from "colyseus.js";

// ---------------------------------------------------------------------------
// Local type that mirrors the server Card schema shape (read-only on client)
// ---------------------------------------------------------------------------
interface CardState {
  id: string;
  type: string;
  x: number;
  y: number;
  parentId: string;
}

export class MainScene extends Phaser.Scene {
  private room!: Room;
  /** Map from card id → Phaser Rectangle used to visually represent each card */
  private cardSprites: Map<string, Phaser.GameObjects.Rectangle> = new Map();
  /** Map from card id → Label text */
  private cardLabels: Map<string, Phaser.GameObjects.Text> = new Map();

  constructor() {
    super({ key: "MainScene" });
  }

  async create() {
    // -----------------------------------------------------------------------
    // 1. Draw a simple grid background so movement is visually obvious
    // -----------------------------------------------------------------------
    const graphics = this.add.graphics();
    graphics.lineStyle(1, 0x666666, 0.4);
    for (let x = 0; x < 800; x += 40) {
      graphics.moveTo(x, 0);
      graphics.lineTo(x, 600);
    }
    for (let y = 0; y < 600; y += 40) {
      graphics.moveTo(0, y);
      graphics.lineTo(800, y);
    }
    graphics.strokePath();

    // Status text shown while connecting
    const statusText = this.add.text(400, 300, "Connecting to server…", {
      fontSize: "18px",
      color: "#ffffff",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    // -----------------------------------------------------------------------
    // 2. Connect to Colyseus
    // -----------------------------------------------------------------------
    try {
      const client = new Client("ws://localhost:2567");
      this.room = await client.joinOrCreate<{ cards: Map<string, CardState> }>("game_room");

      statusText.setText("Connected ✓  Click to move the card");
      this.time.delayedCall(2000, () => statusText.destroy());

      // -------------------------------------------------------------------
      // 3. onAdd — a new card appeared in server state; create sprite and
      //    attach a per-card onChange listener directly on the card instance.
      //
      //    NOTE: In Colyseus v0.15, MapSchema.onChange fires only when map
      //    entries are added/replaced — NOT when nested Schema properties
      //    change. The correct pattern is card.onChange() inside onAdd.
      // -------------------------------------------------------------------
      this.room.state.cards.onAdd((card: CardState, key: string) => {
        this.createCardSprite(card, key);

        // Listen for property mutations on this specific card instance
        (card as unknown as { onChange: (cb: () => void) => void }).onChange(() => {
          const sprite = this.cardSprites.get(key);
          const label = this.cardLabels.get(key);

          if (sprite) {
            this.tweens.add({
              targets: sprite,
              x: card.x,
              y: card.y,
              duration: 150,
              ease: "Sine.easeOut",
            });
          }
          if (label) {
            this.tweens.add({
              targets: label,
              x: card.x,
              y: card.y - 30,
              duration: 150,
              ease: "Sine.easeOut",
            });
          }
        });
      });

      // -------------------------------------------------------------------
      // 5. Drag handler — send move_card to server when card is dragged
      // -------------------------------------------------------------------
      this.input.on("drag", (pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.Rectangle, dragX: number, dragY: number) => {
        if (!this.room) return;
        const id = gameObject.getData("id");
        if (id) {
          this.room.send("move_card", {
            id,
            x: Math.round(dragX),
            y: Math.round(dragY),
          });
        }
      });

    } catch (err) {
      statusText.setText(`Connection failed:\n${(err as Error).message}`);
      statusText.setColor("#ff6666");
      console.error("[MainScene] Failed to connect to Colyseus:", err);
    }
  }

  // -------------------------------------------------------------------------
  // Helper: create a rectangle + label for a given card state
  // -------------------------------------------------------------------------
  private createCardSprite(card: CardState, key: string) {
    const CARD_W = 80;
    const CARD_H = 110;

    const rect = this.add.rectangle(card.x, card.y, CARD_W, CARD_H, 0xf5e6c8)
      .setStrokeStyle(2, 0xa0805a)
      .setInteractive({ useHandCursor: true });

    this.input.setDraggable(rect);
    rect.setData('id', key);

    const label = this.add.text(card.x, card.y - 30, `${card.type}\n${card.id}`, {
      fontSize: "11px",
      color: "#2c1a0e",
      fontFamily: "monospace",
      align: "center",
    }).setOrigin(0.5);

    this.cardSprites.set(key, rect);
    this.cardLabels.set(key, label);

    console.log(`[MainScene] Card '${key}' added at (${card.x}, ${card.y})`);
  }

  // -------------------------------------------------------------------------
  // Helper: small radial "ping" animation at click point for UX feedback
  // -------------------------------------------------------------------------
  private spawnClickIndicator(x: number, y: number) {
    const dot = this.add.circle(x, y, 8, 0xffcc44, 0.8);
    this.tweens.add({
      targets: dot,
      scaleX: 3,
      scaleY: 3,
      alpha: 0,
      duration: 300,
      ease: "Quad.easeOut",
      onComplete: () => dot.destroy(),
    });
  }
}
