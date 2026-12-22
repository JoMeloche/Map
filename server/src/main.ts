import { buildApp } from "./app.ts";
import { CameraStore } from "./cameras/index.ts";
import { closureSources } from "./closures/index.ts";
import { ClosureStore } from "./closures/store.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig();
const store = new ClosureStore(closureSources(config), { log: console.error });
const cameras = new CameraStore(undefined, { log: console.error });
const app = await buildApp(config, store, cameras);
store.start(config.closureRefreshSeconds);
// The publishers update these at most once a day.
cameras.start(3600);
await app.listen({ host: config.host, port: config.port });
console.log(`listening on port ${config.port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    store.stop();
    cameras.stop();
    void app.close();
  });
}
