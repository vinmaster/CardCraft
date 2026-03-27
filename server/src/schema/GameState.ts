import { Schema, MapSchema, type } from "@colyseus/schema";
import { Card } from "./Card";
import { Player } from "./Player";

export class GameState extends Schema {
  @type({ map: Card }) cards = new MapSchema<Card>();
  @type({ map: Player }) players = new MapSchema<Player>();
}
