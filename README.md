# CardCraft 🃏

CardCraft is a multiplayer, physics-based card stacking game inspired by *Stacklands*. Build production pipelines by stacking workers on resource nodes, open booster packs, and manage a growing economy of cards in real-time alongside other players!

## Features 🚀

- **Real-Time Multiplayer**: Built with Colyseus, you can watch other players' mouse cursors move in real time and collaborate on the same board.
- **Card Stacking Mechanics**: Drag and drop cards to build logical stacks.
- **Dynamic Production Engine**: 
  - Place a **Worker** on a **Gold Mine** to start producing **Coins**.
  - Place a **Worker** on a **Tree** to chop **Wood**.
  - Place a **Worker** on a **Stone Mine** to mine **Stone**.
  - Stack multiple workers on the same node to linearly speed up production!
- **Finite Resources**: Trees, Gold Mines, and Stone Mines exhaust themselves and disappear after yielding their cap.
- **The Shop**: Drop a stack of 3 Coins into the Shop to purchase a shiny new **Booster Pack**.
- **Booster Packs**: Click to tear open a booster pack and spawn new workers, nodes, or coins.
- **The Sell Box**: Drag any unwanted cards into the Sell Box to instantly exchange them for a Coin.
- **Auto-Stacking Vacuum**: Spawned resources or opened booster cards will beautifully slide and auto-stack themselves onto nearby matching piles!

## Tech Stack 🛠

- **Client**: [Phaser 3](https://phaser.io/) + [Vite](https://vitejs.dev/) + TypeScript
- **Server**: [Colyseus](https://colyseus.io/) + Express + Node.js + TypeScript

## Quick Start 🏁

### Prerequisites
- [Node.js](https://nodejs.org/) (v16+ recommended)
- npm

### Installation
From the project root directory, install the dependencies for everything (root, client, and server):
```bash
npm run install:all
```

### Development Mode
To run the client and server locally with hot-reloading:
```bash
npm run dev
```
- The Vite development server will host the client on `http://localhost:3000`
- The Colyseus server will run the game logic on `ws://localhost:2567`
- Any changes to the code will automatically reload the application!

### Production Build
To bundle the client for production and compile the server TypeScript:
```bash
npm run build
```

To start the compiled sequence natively:
```bash
npm start
```
The node server will boot up and securely host the static optimized browser files while actively running the multiplayer connection on the exact same port!

## Playing the Game 🎮
1. Hover and drag cards to move them.
2. Drop cards on top of matching types to stack them.
3. Drop workers on top of resource nodes (like Trees or Gold Mines) to begin generation. The progress bar will indicate the cycle speed.
4. If things get messy, drop unwanted cards into the **Sell Box** to convert them into coins.
5. When you save up 3 coins, drop them into the **Shop**!
