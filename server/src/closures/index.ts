import type { Config } from "../config.ts";
import { gatineau } from "./gatineau.ts";
import { montreal } from "./montreal.ts";
import { ontario511 } from "./ontario511.ts";
import { ottawa } from "./ottawa.ts";
import { quebec511 } from "./quebec511.ts";
import { toronto } from "./toronto.ts";
import type { ClosureSource } from "./types.ts";

export function closureSources(config: Config): ClosureSource[] {
  return [ontario511(config.ontario511Key), quebec511, montreal(config.valhallaUrl), toronto, ottawa, gatineau];
}
