# Server

One small Node.js service in front of three open-source parts. It keeps its own copy of the map, so a
user's position, searches and trips never go to anyone else.

| Part | Does | Data |
| --- | --- | --- |
| `src/` (Node.js, Fastify) | The [API](../docs/api.md), the map tiles, and road closures | Public feeds, read every 2 minutes |
| [Valhalla](https://github.com/valhalla/valhalla) | Directions | OpenStreetMap, from Geofabrik |
| [Photon](https://github.com/komoot/photon) | Place and address search | OpenStreetMap, from GraphHopper |
| [Protomaps](https://protomaps.com) file | The map itself | OpenStreetMap |
| `places.geojsonseq` | The always-shown markers, from gas stations to campgrounds | OpenStreetMap, from Geofabrik |

## Run it

You need Docker, 8 GB of free memory and 60 GB of free disk for Ontario and Quebec.

```sh
cd server
docker compose run --rm setup     # downloads the data and builds the road network; slow, once
docker compose up -d --build
curl localhost:8080/api/health
```

Refresh the data every few weeks with the same `setup` command, or only one part of it with
`docker compose run --rm setup map`, `routing`, `places` or `search`. A server set up before the
place markers existed needs `setup places` once. Run `docker compose stop` first, because the
engines keep their files open, and `docker compose up -d` afterwards.

`compose.yaml` limits what each part can take from the machine:

| Part | Limit | Measured on Ontario and Quebec in December 2026 |
| --- | --- | --- |
| API | 1 GB | 0.3 GB |
| Directions | 2 GB | 0.9 GB after 90 long trips |
| Search | 4 GB | Not measured. Its Java heap is capped at 2 GB |
| Setup, only while it runs | 6 GB | 4 GB, with four threads |

Settings go in `server/.env`, which git ignores:

| Setting | Meaning |
| --- | --- |
| `ONTARIO511_KEY` | Key for Ontario's highway closures. [Request one from 511](https://511on.ca/developers/doc). Without it, that source is off |
| `PUBLIC_URL` | Address the apps use, such as `https://map.example.org`. Needed behind a proxy |
| `TRUST_PROXY` | `true` only behind a proxy that sets `X-Forwarded-For`; rate limits then see real clients |
| `PORT` | Default 8080 |
| `ADDRESS` | Which of the machine's addresses to listen on. Default `127.0.0.1`: this machine only. Docker's ports bypass ufw, so `0.0.0.0` opens the server to the whole network |
| `DATA_DIR` | Folder for the data, such as `/srv/map`. Default: a Docker volume |

## Reach it from your phones

The phone apps need an `https` address.

**Privately, with Tailscale.** This doesn't touch a web server that already uses ports 80 and 443.

1. On the [DNS page](https://login.tailscale.com/admin/dns) of Tailscale's admin console, turn on MagicDNS and
   HTTPS certificates. The machine's name and your tailnet's name then appear in a public list of certificates.
2. On the server, run `sudo tailscale serve --bg --https=8443 http://127.0.0.1:8080`. It prints the address, and
   it comes back by itself after a restart. Don't use `tailscale funnel`, which makes the server public.
3. Put that address in `server/.env`, then run `docker compose up -d`:

   ```sh
   PUBLIC_URL=https://your-server.your-tailnet.ts.net:8443
   TRUST_PROXY=true
   ```

4. With Tailscale on, open the address in the phone's browser, then enter it in the app's settings, port included.

`tailscale serve status` shows what is shared, and `sudo tailscale serve --https=8443 off` stops it.

**Through a proxy**, such as nginx: send it to `http://127.0.0.1:8080`, set `PUBLIC_URL` and `TRUST_PROXY`, and
**turn off or strip its access log**.

## Speed and red-light cameras

The server reads the official lists from Quebec, Toronto, Ottawa, Peel and York every hour (`src/cameras/`),
and adds the cameras along a route to the route itself. A camera counts only if the route uses a road that it
watches, in its direction when that is published. OpenStreetMap isn't used, because it still has the speed
cameras that Ontario banned in November 2025.

A few entries give no alert, because their published point isn't on the road they name: in December 2026,
8 of Quebec's 130 mobile sites and 2 of Ottawa's 83 cameras.

## Develop

```sh
npm ci
npm test                    # quick tests
./scripts/test-engine.sh    # the same, plus directions on a real Valhalla and a made-up town
npm run check               # types
npm run markers             # redraws markers/ after a colour in ../themes/themes.json changes
npm run dev                 # needs VALHALLA_URL, PHOTON_URL and MAP_DIR, see src/config.ts
```

## Privacy rules

- Places and search texts come in POST bodies only, never in an address.
- Requests are never logged. The routing and search engines have logging turned off in `compose.yaml`.
- Rate limits hold client addresses in memory for one minute.
- Closures are sent as one file for the whole region, so the server can't tell which area someone looks at.
- The web page's security policy blocks connections to any other host, and browser location.

The server does see the start and end of a trip while it works out the route.

## How closures change a route

The server asks for a route, checks whether it runs along a road that is fully closed right now, and if so
asks again without that stretch, up to 10 times. A closure counts only if the route follows it, in the
closed direction, so crossing a closed street doesn't cause a detour. Partial closures are shown but don't
change the route. If there is no way around, the answer lists the closure under `remaining`.

Known limits:

- Quebec describes closures in words. Only wording that clearly closes the whole road counts as closed;
  see `severity()` in `src/closures/quebec511.ts`.
- Toronto doesn't say which direction a one-way closure affects, so both are avoided.
- Some Toronto closures are filed as ordinary construction. They are avoided only when the
  note opens by saying the road is closed and the work is continuous.
- Closures don't yet include live traffic.
