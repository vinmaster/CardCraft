import { Schema, MapSchema, type } from "@colyseus/schema";
import { Card } from "./Card";

export class GameState extends Schema {
  @type({ map: Card }) cards = new MapSchema<Card>();
}
