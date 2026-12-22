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
  progress: number;
}

interface PlayerState {
  sessionId: string;
  cursorX: number;
  cursorY: number;
}

export class MainScene extends Phaser.Scene {
  private room!: Room;
  /** Map from card id → Phaser Container used to visually represent each card */
  private cardSprites: Map<string, Phaser.GameObjects.Container> = new Map();
  /** Map from card id → Label text */
  private cardLabels: Map<string, Phaser.GameObjects.Text> = new Map();
  private playerCursors: Map<string, Phaser.GameObjects.Container> = new Map();
  private draggedCardId: string | null = null;

  constructor() {
    super({ key: "MainScene" });
  }

  preload() {
    this.load.image("coin", "assets/coin.png");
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
      // Use dynamic host for production, fallback to 2567 for local vite dev server
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const host = window.location.port === "3000" ? "localhost:2567" : window.location.host;

      const client = new Client(`${protocol}://${host}`);
      this.room = await client.joinOrCreate<{ cards: Map<string, CardState>; players: Map<string, PlayerState> }>("game_room");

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
            let isBeingDragged = false;
            let curr = key;
            while (curr) {
              if (curr === this.draggedCardId) { isBeingDragged = true; break; }
              const c = this.room.state.cards.get(curr);
              curr = c ? c.parentId : "";
            }

            const ease = isBeingDragged ? "Sine.easeOut" : "Back.easeOut";
            const duration = isBeingDragged ? 100 : 300;

            this.tweens.add({
              targets: sprite,
              x: card.x,
              y: card.y,
              duration: duration,
              ease: ease,
            });
          }

          if (card.type === "shop" && label) {
            const costLeft = 3 - ((card.value || 0) % 3);
            label.setText(`Shop\n(${costLeft} left)`);
          }

          if ((card.type === "tree" || card.type === "gold_mine" || card.type === "stone_mine") && label) {
            let displayName = "Tree";
            if (card.type === "gold_mine") displayName = "Gold Mine";
            if (card.type === "stone_mine") displayName = "Stone Mine";
            label.setText(`${displayName}\n(${card.value} left)`);
          }

          if (sprite) {
            const pbBg = sprite.getByName("pbBg") as Phaser.GameObjects.Rectangle;
            const pbFill = sprite.getByName("pbFill") as Phaser.GameObjects.Rectangle;
            if (pbBg && pbFill) {
              if (card.progress >= 0 && card.progress <= 100) {
                pbBg.setVisible(true);
                pbFill.setVisible(true);
                const targetWidth = (card.progress / 100) * 60;
                this.tweens.add({
                  targets: pbFill,
                  width: targetWidth,
                  duration: 200,
                  ease: "Linear"
                });
              } else {
                pbBg.setVisible(false);
                pbFill.setVisible(false);
                pbFill.width = 0;
              }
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
      // 4. Players (Cursors)
      // -------------------------------------------------------------------
      this.room.state.players.onAdd((player: PlayerState, sessionId: string) => {
        // Don't render a cursor for ourselves
        if (sessionId === this.room.sessionId) return;

        const cursorContainer = this.add.container(player.cursorX, player.cursorY);
        cursorContainer.setDepth(10000); // Always on top

        // Draw a simple cursor shape (an arrow)
        const pointerShape = this.add.polygon(0, 0, [0, 0, 15, 10, 5, 10, 0, 20], 0xff33cc).setOrigin(0);
        cursorContainer.add(pointerShape);

        const label = this.add.text(10, 15, sessionId.substring(0, 4), {
          fontSize: "10px",
          color: "#ffffff",
          stroke: "#000000",
          strokeThickness: 2
        });
        cursorContainer.add(label);

        this.playerCursors.set(sessionId, cursorContainer);

        (player as unknown as { onChange: (cb: () => void) => void }).onChange(() => {
          const cursor = this.playerCursors.get(sessionId);
          if (cursor) {
            this.tweens.add({
              targets: cursor,
              x: player.cursorX,
              y: player.cursorY,
              duration: 50,
              ease: "Linear"
            });
          }
        });
      });

      this.room.state.players.onRemove((player: PlayerState, sessionId: string) => {
        const cursor = this.playerCursors.get(sessionId);
        if (cursor) cursor.destroy();
        this.playerCursors.delete(sessionId);
      });

      let lastMoveTime = 0;
      this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
        if (!this.room) return;
        const now = this.time.now;
        if (now - lastMoveTime > 50) {
          this.room.send("cursor_move", { x: Math.round(pointer.x), y: Math.round(pointer.y) });
          lastMoveTime = now;
        }
      });

      // -------------------------------------------------------------------
      // 5. Drag handler — send move_card to server when card is dragged
      // -------------------------------------------------------------------
      this.input.on("pointerdown", (pointer: Phaser.Input.Pointer, gameObjects: Phaser.GameObjects.GameObject[]) => {
        if (gameObjects.length > 0) {
          const gameObject = gameObjects[0] as Phaser.GameObjects.Container;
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
          const gameObject = gameObjects[0] as Phaser.GameObjects.Container;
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

      this.input.on("dragstart", (pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.Container) => {
        if (!this.room) return;
        const id = gameObject.getData("id");
        if (id) {
          this.draggedCardId = id;
          this.room.send("drag_start", { id });
          this.updateDepths();
          gameObject.setData("clickStartX", undefined); // It's a drag, so cancel any potential click
        }
      });

      this.input.on("drag", (pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.Container, dragX: number, dragY: number) => {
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

      this.input.on("dragend", (pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.Container) => {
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
    let CARD_W = 80;
    let CARD_H = 110;
    let fillAlpha = 1;
    let strokeColor = 0x4a3b2b;
    let strokeWidth = 2;

    let color = 0xf5e6c8; // beige generic
    if (card.type === "gold_mine") color = 0xb8860b; // dark golden rod
    if (card.type === "coin") color = 0xffd700; // gold
    if (card.type === "stone_mine") color = 0x808080; // Gray
    if (card.type === "stone") color = 0xa9a9a9; // DarkGray
    if (card.type === "booster") color = 0x8a2be2; // purple
    if (card.type === "worker") color = 0x4682b4; // steel blue
    if (card.type === "tree") color = 0x2e8b57; // sea green
    if (card.type === "wood") color = 0xdeb887; // burly wood

    const isZone = card.type === "shop" || card.type === "sell_box";
    if (isZone) {
      CARD_W = 100;
      CARD_H = 130;
      fillAlpha = 0.2; // subtle backdrop
      strokeWidth = 3; // strong edge
      if (card.type === "shop") {
        color = 0x228b22; // forest green
        strokeColor = 0x228b22;
      } else {
        color = 0xcd5c5c; // indian red
        strokeColor = 0xcd5c5c;
      }
    }

    const container = this.add.container(card.x, card.y - 40);
    container.setSize(CARD_W, CARD_H);
    container.setInteractive({ useHandCursor: true });
    this.input.setDraggable(container);
    container.setData('id', key);

    const rect = this.add.rectangle(0, 0, CARD_W, CARD_H, color, fillAlpha)
      .setStrokeStyle(strokeWidth, strokeColor);
    container.add(rect);

    if (isZone) {
      const innerRect = this.add.rectangle(0, 5, 80, 110, 0x000000, 0)
        .setStrokeStyle(2, strokeColor, 0.4);
      container.add(innerRect);
    }

    if (card.type === "coin") {
      const coinImg = this.add.image(0, 10, "coin");
      coinImg.setDisplaySize(60, 60);
      container.add(coinImg);
    }

    let labelText = `${card.type}`;
    if (card.type === "tree" || card.type === "gold_mine" || card.type === "stone_mine") {
      let displayName = "Tree";
      if (card.type === "gold_mine") displayName = "Gold Mine";
      if (card.type === "stone_mine") displayName = "Stone Mine";
      labelText = `${displayName}\n(${card.value} left)`;
    }
    if (card.type === "shop") {
      const costLeft = 3 - ((card.value || 0) % 3);
      labelText = `Shop\n(${costLeft} left)`;
    }
    if (card.type === "sell_box") labelText = `Sell Box`;

    // Position label dynamically
    const labelY = isZone ? -45 : -30;
    const label = this.add.text(0, labelY, labelText, {
      fontSize: "11px",
      color: "#2c1a0e",
      fontFamily: "monospace",
      align: "center",
      fontStyle: isZone ? "bold" : "normal"
    }).setOrigin(0.5);
    container.add(label);

    // Progress Bar components
    const pbBg = this.add.rectangle(0, -65, 60, 8, 0x000000, 0.5);
    pbBg.name = "pbBg";
    pbBg.setVisible(false);
    container.add(pbBg);

    const pbFill = this.add.rectangle(-30, -65, 0, 8, 0x44ff44);
    pbFill.name = "pbFill";
    pbFill.setOrigin(0, 0.5);
    pbFill.setVisible(false);
    container.add(pbFill);

    this.cardSprites.set(key, container);
    this.cardLabels.set(key, label);

    // Entry animation (pop out)
    const targetY = card.y;
    container.setScale(0);

    this.tweens.add({
      targets: container,
      scaleX: 1,
      scaleY: 1,
      duration: 300,
      ease: "Back.easeOut",
    });

    this.tweens.add({
      targets: container,
      y: targetY,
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
