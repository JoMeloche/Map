import { FeedStore, type StoreOptions } from "../closures/store.ts";
import { ottawa } from "./ottawa.ts";
import { peel } from "./peel.ts";
import { quebec } from "./quebec.ts";
import { toronto } from "./toronto.ts";
import type { Camera, CameraSource } from "./types.ts";
import { york } from "./york.ts";

/**
 * Only lists that the government or city running the cameras keeps up to date. OpenStreetMap is left
 * out on purpose: it still has the speed cameras that Ontario banned on November 14, 2025.
 */
const SOURCES = [quebec, toronto, ottawa, peel, york];

export class CameraStore extends FeedStore<Camera> {
  constructor(sources: CameraSource[] = SOURCES, options?: StoreOptions) {
    // Cameras seldom move, so an old list is better than none for a month.
    super("cameras", sources, 30 * 24 * 3600_000, options);
  }
}
