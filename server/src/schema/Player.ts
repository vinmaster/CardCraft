import { Schema, type } from "@colyseus/schema";

export class Player extends Schema {
  @type("string") sessionId: string = "";
  @type("number") cursorX: number = 0;
  @type("number") cursorY: number = 0;
}
