name: phaser-colyseus-architecture
description: Use this skill when generating, modifying, or debugging code for the multiplayer card-stacking game. It contains the strict architectural rules for integrating Phaser 3 (client) with Colyseus (authoritative server) to handle physics, state sync, and card parent/child stacking logic.
---

## Goal
Enforce an Authoritative Server architecture using Colyseus for state management and Phaser 3 for client-side rendering. The client must never calculate its own permanent state.

## Architectural Rules

### 1. Server State (Colyseus)
- The server is the absolute source of truth. 
- **Card Schema:** Every card in the Colyseus room state must track: `id` (string), `type` (string), `x` (number), `y` (number), and crucially, `parentId` (string | null).
- **Stacking Logic:** A stack is mathematically defined by the `parentId`. If Card B is stacked on Card A, Card B's `parentId` equals Card A's `id`. 
- **Validation:** When a client requests a move, the server must validate the distance between cards before allowing a stack.

### 2. Client Rendering (Phaser 3)
- The client acts as a "dumb terminal." It renders the state provided by Colyseus.
- **Physics:** Use Phaser's built-in Matter.js or Arcade physics strictly for client-side "feel" (dragging, dropping, bumping), but snap the final position to the server's coordinated state upon dropping.
- **Interpolation:** When receiving state updates from Colyseus, smoothly lerp (linear interpolate) the Phaser sprites to their new X/Y coordinates to prevent visual stuttering.

### 3. Network Flow
- **Input:** When a player drags and drops a card, the client sends a message: `room.send("card_move", { cardId, targetX, targetY, targetId })`.
- **Mutation:** The server validates the move, updates the Colyseus State schema, and broadcasts the delta.
- **Render:** The client listens for `room.state.cards.onAdd` and `room.state.cards.onChange` to update the Phaser display.

## Constraints
- DO NOT write logic where the client updates its own permanent X/Y coordinates without server confirmation.
- DO NOT send the entire board state every frame; rely strictly on Colyseus delta compression.