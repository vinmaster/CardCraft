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
  value: number;
}

export class MainScene extends Phaser.Scene {
  private room!: Room;
  /** Map from card id → Phaser Rectangle used to visually represent each card */
  private cardSprites: Map<string, Phaser.GameObjects.Rectangle> = new Map();
  /** Map from card id → Label text */
  private cardLabels: Map<string, Phaser.GameObjects.Text> = new Map();
  private draggedCardId: string | null = null;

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
            
            if (card.type === "shop") {
              const costLeft = 3 - ((card.value || 0) % 3);
              label.setText(`Shop\n(${costLeft} left)`);
            }
          }
          this.updateDepths();
        });
      });

      this.room.state.cards.onRemove((card: CardState, key: string) => {
        const sprite = this.cardSprites.get(key);
        const label = this.cardLabels.get(key);
        if (sprite) sprite.destroy();
        if (label) label.destroy();
        this.cardSprites.delete(key);
        this.cardLabels.delete(key);
      });

      // -------------------------------------------------------------------
      // 5. Drag handler — send move_card to server when card is dragged
      // -------------------------------------------------------------------
      this.input.on("pointerdown", (pointer: Phaser.Input.Pointer, gameObjects: Phaser.GameObjects.GameObject[]) => {
        if (gameObjects.length > 0) {
          const gameObject = gameObjects[0] as Phaser.GameObjects.Rectangle;
          const id = gameObject.getData("id");
          if (id) {
            gameObject.setData("clickStartX", pointer.x);
            gameObject.setData("clickStartY", pointer.y);
            gameObject.setData("clickStartTime", this.time.now);
          }
        }
      });

      this.input.on("pointerup", (pointer: Phaser.Input.Pointer, gameObjects: Phaser.GameObjects.GameObject[]) => {
          if (gameObjects.length > 0) {
             const gameObject = gameObjects[0] as Phaser.GameObjects.Rectangle;
             const id = gameObject.getData("id");
             if (id && gameObject.getData("clickStartX") !== undefined) {
               const dx = pointer.x - gameObject.getData("clickStartX");
               const dy = pointer.y - gameObject.getData("clickStartY");
               const dt = this.time.now - gameObject.getData("clickStartTime");
               if (Math.hypot(dx, dy) < 5 && dt < 300) {
                 // It's a short click, notify server
                 this.room.send("click_card", { id });
                 this.spawnClickIndicator(pointer.x, pointer.y);
                 gameObject.setData("clickStartX", undefined);
               }
             }
          }
      });

      this.input.on("dragstart", (pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.Rectangle) => {
          if (!this.room) return;
          const id = gameObject.getData("id");
          if (id) {
            this.draggedCardId = id;
            this.room.send("drag_start", { id });
            this.updateDepths();
            gameObject.setData("clickStartX", undefined); // It's a drag, so cancel any potential click
          }
      });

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
      
      this.input.on("dragend", (pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.Rectangle) => {
          if (!this.room) return;
          const id = gameObject.getData("id");
          if (id) {
             this.draggedCardId = null;
             this.updateDepths();
             this.room.send("drop_card", { id });
          }
      });

    } catch (err) {
      statusText.setText(`Connection failed:\n${(err as Error).message}`);
      statusText.setColor("#ff6666");
      console.error("[MainScene] Failed to connect to Colyseus:", err);
    }
  }

  // -------------------------------------------------------------------------
  // Helper: sort rendering depths so stacks appear correctly
  // -------------------------------------------------------------------------
  private updateDepths() {
    if (!this.room) return;
    this.room.state.cards.forEach((card: CardState, key: string) => {
        const sprite = this.cardSprites.get(key);
        const label = this.cardLabels.get(key);
        
        // Base depth is Y coordinate
        let depth = card.y;
        
        // If this card is part of the stack currently being dragged, bring it to front
        let inDraggedStack = false;
        let curr = key;
        while (curr) {
          if (curr === this.draggedCardId) {
            inDraggedStack = true;
            break;
          }
          const c = this.room.state.cards.get(curr);
          curr = c ? c.parentId : "";
        }
        
        if (inDraggedStack) {
            depth += 5000;
        }

        if (sprite) sprite.setDepth(depth);
        if (label) label.setDepth(depth + 0.1);
    });
  }

  // -------------------------------------------------------------------------
  // Helper: create a rectangle + label for a given card state
  // -------------------------------------------------------------------------
  private createCardSprite(card: CardState, key: string) {
    const CARD_W = 80;
    const CARD_H = 110;

    let color = 0xf5e6c8; // basic (beige)
    if (card.type === "coin") color = 0xffd700; // gold
    if (card.type === "booster") color = 0x8a2be2; // purple
    if (card.type === "worker") color = 0x4682b4; // steel blue
    if (card.type === "shop") color = 0x228b22; // forest green
    if (card.type === "sell_box") color = 0xcd5c5c; // indian red

    const rect = this.add.rectangle(card.x, card.y, CARD_W, CARD_H, color)
      .setStrokeStyle(2, 0x4a3b2b)
      .setInteractive({ useHandCursor: true });

    if (card.type !== "shop" && card.type !== "sell_box") {
        this.input.setDraggable(rect);
    }
    
    rect.setData('id', key);

    let labelText = `${card.type}\n${card.id}`;
    if (card.type === "shop") {
      const costLeft = 3 - ((card.value || 0) % 3);
      labelText = `Shop\n(${costLeft} left)`;
    }
    if (card.type === "sell_box") labelText = `Sell Box`;

    const label = this.add.text(card.x, card.y - 30, labelText, {
      fontSize: "11px",
      color: "#2c1a0e",
      fontFamily: "monospace",
      align: "center",
    }).setOrigin(0.5);

    this.cardSprites.set(key, rect);
    this.cardLabels.set(key, label);

    // Entry animation (pop out)
    const targetY = card.y;
    rect.setScale(0);
    label.setScale(0);
    
    // Start them slightly higher
    rect.y = targetY - 40;
    label.y = targetY - 70;

    this.tweens.add({
      targets: [rect, label],
      scaleX: 1,
      scaleY: 1,
      duration: 300,
      ease: "Back.easeOut",
    });

    this.tweens.add({
      targets: rect,
      y: targetY,
      duration: 500,
      ease: "Bounce.easeOut",
    });

    this.tweens.add({
      targets: label,
      y: targetY - 30,
      duration: 500,
      ease: "Bounce.easeOut",
    });

    this.updateDepths();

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
