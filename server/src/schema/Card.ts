import { Schema, type } from "@colyseus/schema";

export class Card extends Schema {
  @type("string") id: string = "";
  @type("string") type: string = "basic";
  @type("number") x: number = 0;
  @type("number") y: number = 0;
  @type("string") parentId: string = ""; // empty string = no parent
  @type("number") value: number = 0;
  @type("number") progress: number = -1; // -1 means no progress bar
}
