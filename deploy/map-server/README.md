# Offline Map Server

The `map-server` container serves versioned map packages as local static files.
It has no host port and is reachable only from the internal Compose network.
Both the data directory and the Nginx configuration are mounted read-only.

The expected layout is:

```text
data/
  catalog.json
  maps/
    <package-id>/
      manifest.json
      style.json
      *.pmtiles
nginx.conf
```

`catalog.json` selects the active flat and optional terrain packages. Package
files are served below `/maps/` and support byte-range requests required by
PMTiles. The application exposes these resources through the local
`OSIRIS_MAP_URL` rewrite only; no runtime map download is performed.

Validate, publish, back up, and roll back packages with the Windows tools under
`scripts/maps/`. Restart only the map server after changing the catalog:

```powershell
docker compose --env-file deploy\.env.offline -f deploy\compose.yml restart map-server
```
