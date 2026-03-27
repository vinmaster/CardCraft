import { Room, Client } from "colyseus";
import { GameState } from "../schema/GameState";
import { Card } from "../schema/Card";
import { Player } from "../schema/Player";

interface MoveCardMessage {
  id: string;
  x: number;
  y: number;
}

export class GameRoom extends Room<GameState> {
  private workerTimers = new Map<string, number>();

  onCreate(_options: Record<string, unknown>) {
    this.setState(new GameState());

    // Loop at 5 ticks per second for smooth progress bars
    this.setSimulationInterval((deltaTime) => this.update(deltaTime), 200);

    // Seed test cards so the client has something to interact with immediately
    this.spawnCard("card_1", "basic", 100, 50);
    this.spawnCard("card_2", "basic", 200, 50);
    this.spawnCard("card_3", "booster", 100, 200);
    this.spawnCard("card_4", "worker", 250, 200);
    this.spawnCard("card_5", "coin", 350, 200);
    this.spawnCard("card_6", "tree", 450, 200);
    this.spawnCard("card_shop", "shop", 100, 500);
    this.spawnCard("card_sell", "sell_box", 700, 500);

    // Listen for move_card messages from clients
    this.onMessage("move_card", (client: Client, data: MoveCardMessage) => {
      const card = this.state.cards.get(data.id);
      if (!card) {
        console.warn(`[GameRoom] move_card ignored — card '${data.id}' not found`);
        return;
      }

      const dx = data.x - card.x;
      const dy = data.y - card.y;

      card.x += dx;
      card.y += dy;
      this.offsetChildren(card, dx, dy);
      // console.log(`[GameRoom] Moved '${data.id}' to (${data.x}, ${data.y}) by ${client.sessionId}`);
    });

    this.onMessage("drag_start", (client: Client, data: { id: string }) => {
      const card = this.state.cards.get(data.id);
      if (card) {
        card.parentId = "";
        // console.log(`[GameRoom] Detached '${data.id}' for dragging`);
      }
    });

    this.onMessage("drop_card", (client: Client, data: { id: string }) => {
      const card = this.state.cards.get(data.id);
      if (!card) return;

      let bestTarget: Card | null = null;
      let minDistance = 50;
      let handledSpecial = false;

      this.state.cards.forEach((target) => {
        if (target.id === card.id || handledSpecial) return;

        // Prevent cyclic dependencies
        let isDescendant = false;
        let curr = target;
        while (curr.parentId) {
          if (curr.parentId === card.id) {
            isDescendant = true; break;
          }
          curr = this.state.cards.get(curr.parentId)!;
          if (!curr) break;
        }
        if (isDescendant) return;

        const dist = Math.hypot(card.x - target.x, card.y - target.y);
        if (dist < minDistance) {
          if (target.type === "shop" && card.type === "coin") {
            // Consume coin stack
            let curr: Card | undefined = card;
            let count = 0;
            while (curr) {
              if (curr.type === "coin") {
                count++;
                const toDeleteId = curr.id;
                // find next child before deleting
                let nextChild: Card | undefined = undefined;
                this.state.cards.forEach(c => { if (c.parentId === toDeleteId) nextChild = c; });

                this.state.cards.delete(toDeleteId);
                curr = nextChild;
              } else {
                curr.parentId = ""; // drop the rest
                break;
              }
            }

            const targetCard = target as Card;
            const previousValue = targetCard.value;
            targetCard.value += count;

            // Spawn boosters depending on how many multiples of 3 we just crossed
            const newBoosters = Math.floor(targetCard.value / 3) - Math.floor(previousValue / 3);
            for (let i = 0; i < newBoosters; i++) {
              const rId = "card_booster_" + Math.random().toString(36).substr(2, 6);
              this.spawnCard(rId, "booster", targetCard.x + 80 + (i * 20), targetCard.y);
            }

            console.log(`[GameRoom] Shop consumed ${count} coins. Total: ${targetCard.value}`);
            handledSpecial = true;
          } else if (target.type === "sell_box" && card.type !== "coin" && card.type !== "shop" && card.type !== "sell_box") {
            // Consume valid card stack
            let curr: Card | undefined = card;
            let soldCount = 0;
            while (curr) {
              if (curr.type !== "coin" && curr.type !== "shop" && curr.type !== "sell_box") {
                soldCount++;
                const toDeleteId = curr.id;

                // Keep track of the next attached item to process
                let nextChild: Card | undefined = undefined;
                this.state.cards.forEach(c => { if (c.parentId === toDeleteId) nextChild = c; });

                this.state.cards.delete(toDeleteId);

                // Make sure to clean up any active workers running on deleted cards
                this.workerTimers.delete(toDeleteId);
                curr = nextChild;
              } else {
                curr.parentId = ""; // disconnect invalid cards so they simply drop out
                break;
              }
            }

            // Spawn a coin for every card successfully sold as a single stack
            let firstCoinId: string | null = null;
            let previousCoinId: string | null = null;

            for (let i = 0; i < soldCount; i++) {
              const rId = "coin_" + Math.random().toString(36).substr(2, 6);
              this.spawnCard(rId, "coin", target.x + 80, target.y + (i * 20));

              const spawnedCoin = this.state.cards.get(rId);
              if (spawnedCoin) {
                // Ensure perfect visual stacking offset regardless of individual spawn clamps
                spawnedCoin.y = target.y + (i * 20);

                if (previousCoinId) {
                  spawnedCoin.parentId = previousCoinId;
                } else {
                  firstCoinId = rId;
                }
                previousCoinId = rId;
              }
            }

            // If the stack is too tall and goes off screen, push the entire stack back
            if (firstCoinId) {
              const rootCoin = this.state.cards.get(firstCoinId);
              if (rootCoin) this.enforceBounds(rootCoin);
            }

            console.log(`[GameRoom] Sell box consumed ${soldCount} cards.`);
            handledSpecial = true;
          } else if (card.type === target.type || (card.type === "worker" && (target.type === "basic" || target.type === "tree"))) {
            bestTarget = target;
            minDistance = dist;
          }
        }
      });

      if (handledSpecial) return;

      if (bestTarget) {
        const targetCard = bestTarget as Card;
        card.parentId = targetCard.id;
        // Shift logically stacked items slightly
        const targetY = targetCard.y + 20;
        const targetX = targetCard.x;

        const dy = targetY - card.y;
        const dx = targetX - card.x;

        card.x += dx;
        card.y += dy;
        this.offsetChildren(card, dx, dy);
        // console.log(`[GameRoom] Stacked '${card.id}' on '${targetCard.id}'`);
      }

      // After dropping, ensure the ENTIRE stack remains in-bounds (pushing back if out)
      let rootCard = card;
      while (rootCard.parentId) {
        const p = this.state.cards.get(rootCard.parentId);
        if (p) rootCard = p;
        else break;
      }
      this.enforceBounds(rootCard);
    });

    this.onMessage("click_card", (client: Client, data: { id: string }) => {
      const card = this.state.cards.get(data.id);
      if (!card) return;

      if (card.type === "booster") {
        this.state.cards.delete(card.id);
        const types = ["basic", "worker", "tree"];
        for (let i = 0; i < 3; i++) {
          const newType = types[Math.floor(Math.random() * types.length)];
          const rId = "card_" + Math.random().toString(36).substr(2, 6);
          this.spawnCard(rId, newType, card.x + ((i - 1) * 60), card.y - 40, false);
        }
        // console.log(`[GameRoom] Opened booster ${card.id}`);
      }
    });

    this.onMessage("cursor_move", (client: Client, data: { x: number; y: number }) => {
      const player = this.state.players.get(client.sessionId);
      if (player) {
        player.cursorX = data.x;
        player.cursorY = data.y;
      }
    });

    console.log("[GameRoom] Room created, test card seeded at (100, 100)");
  }

  onJoin(client: Client) {
    console.log(`[GameRoom] ${client.sessionId} joined`);
    const player = new Player();
    player.sessionId = client.sessionId;
    player.cursorX = -100;
    player.cursorY = -100;
    this.state.players.set(client.sessionId, player);
  }

  onLeave(client: Client) {
    console.log(`[GameRoom] ${client.sessionId} left`);
    this.state.players.delete(client.sessionId);
  }

  onDispose() {
    console.log("[GameRoom] Room disposed");
  }

  update(deltaTime: number) {
    // Optimization: Build a quick lookup of parentId -> child card to trace stacks
    const getChildren = new Map<string, Card>();
    this.state.cards.forEach(c => {
      if (c.parentId) getChildren.set(c.parentId, c);
    });

    this.state.cards.forEach((card) => {
      // Only "basic" and "tree" cards act as production centers
      if (card.type === "basic" || card.type === "tree") {
        let workerCount = 0;
        let curr = getChildren.get(card.id);

        // Count consecutive workers stacked
        while (curr && curr.type === "worker") {
          workerCount++;
          curr = getChildren.get(curr.id);
        }

        if (workerCount > 0) {
          const spawnTime = Math.max(1000, 5000 - ((workerCount - 1) * 2000));
          let timer = this.workerTimers.get(card.id) || 0;
          timer += deltaTime;

          card.progress = Math.min(100, Math.floor((timer / spawnTime) * 100));

          if (timer >= spawnTime) {
            timer = 0;
            const resourceType = card.type === "tree" ? "wood" : "coin";
            const rId = resourceType + "_" + Math.random().toString(36).substr(2, 6);
            // Spawn resource physically underneath the stack
            this.spawnCard(rId, resourceType, card.x + (Math.random() * 40 - 20), card.y + 60, true);

            if (card.type === "tree") {
              card.value -= 1;
              if (card.value <= 0) {
                // Unparent any immediate child so the workers don't vanish with the tree
                this.state.cards.forEach((c) => {
                  if (c.parentId === card.id) {
                    c.parentId = "";
                  }
                });
                card.progress = -1;
                this.state.cards.delete(card.id);
                this.workerTimers.delete(card.id);
                return; // stop processing this deleted card
              }
            }
          }
          this.workerTimers.set(card.id, timer);
        } else {
          card.progress = -1;
          this.workerTimers.delete(card.id);
        }
      }
    });
  }

  private spawnCard(id: string, type: string, x: number, y: number, autoStack: boolean = false) {
    const card = new Card();
    card.id = id;
    card.type = type;

    const MARGIN_X = 50;
    const MARGIN_Y = 65;
    card.x = Math.max(MARGIN_X, Math.min(800 - MARGIN_X, x));
    card.y = Math.max(MARGIN_Y, Math.min(600 - MARGIN_Y, y));

    card.parentId = "";
    card.value = type === "tree" ? 3 : 0;
    card.progress = -1;
    this.state.cards.set(id, card);

    if (autoStack) {
      const initialTarget = this.findAutoStackTarget(card);
      if (initialTarget) {
        // Wait for client spawn animation to finish, then slide into stack
        this.clock.setTimeout(() => {
          const c = this.state.cards.get(id);
          if (c && !c.parentId) {
            this.attemptAutoStack(c);
          }
        }, 600);
      } else {
        let rootCard = card;
        while (rootCard.parentId) {
          const p = this.state.cards.get(rootCard.parentId);
          if (p) rootCard = p;
          else break;
        }
        this.enforceBounds(rootCard);
      }
    } else {
      this.enforceBounds(card);
    }
  }

  private attemptAutoStack(card: Card) {
    const target = this.findAutoStackTarget(card);
    if (target) {
      this.executeAutoStack(card, target);
    }
  }

  private findAutoStackTarget(card: Card): Card | null {
    let bestTarget: Card | null = null;
    let minDistance = 150; // Increased radius to catch stacks above/below/left/right

    this.state.cards.forEach((target) => {
      if (target.id === card.id) return;

      let isDescendant = false;
      let curr = target;
      while (curr.parentId) {
        if (curr.parentId === card.id) {
          isDescendant = true; break;
        }
        curr = this.state.cards.get(curr.parentId)!;
        if (!curr) break;
      }
      if (isDescendant) return;

      const dist = Math.hypot(card.x - target.x, card.y - target.y);

      if (dist < minDistance && card.type === target.type) {
        // Is target the top of a stack?
        let isTargetTop = true;
        this.state.cards.forEach((c) => {
          if (c.parentId === target.id) isTargetTop = false;
        });

        if (isTargetTop) {
          bestTarget = target;
          minDistance = dist;
        }
      }
    });

    return bestTarget;
  }

  private executeAutoStack(card: Card, targetCard: Card) {
    card.parentId = targetCard.id;

    const targetY = targetCard.y + 20;
    const targetX = targetCard.x;

    const dy = targetY - card.y;
    const dx = targetX - card.x;

    card.x += dx;
    card.y += dy;
    this.offsetChildren(card, dx, dy);
    console.log(`[GameRoom] Auto-Stacked spawned '${card.id}' on '${targetCard.id}'`);

    let rootCard = card;
    while (rootCard.parentId) {
      const p = this.state.cards.get(rootCard.parentId);
      if (p) rootCard = p;
      else break;
    }
    this.enforceBounds(rootCard);
  }

  private offsetChildren(currentCard: Card, offsetX: number, offsetY: number) {
    this.state.cards.forEach((child) => {
      if (child.parentId === currentCard.id) {
        child.x += offsetX;
        child.y += offsetY;
        this.offsetChildren(child, offsetX, offsetY);
      }
    });
  }

  private enforceBounds(root: Card) {
    const MARGIN_X = 50;
    const MARGIN_Y = 65;

    let clampedX = Math.max(MARGIN_X, Math.min(800 - MARGIN_X, root.x));
    let clampedY = Math.max(MARGIN_Y, Math.min(600 - MARGIN_Y, root.y));

    const dx = clampedX - root.x;
    const dy = clampedY - root.y;

    if (dx !== 0 || dy !== 0) {
      root.x += dx;
      root.y += dy;
      this.offsetChildren(root, dx, dy);
    }
  }
}

