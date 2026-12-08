# Performance-benchmark van de website

Meet elke pagina in Chromium (Playwright) met 4× CPU-vertraging, zoals een zwakke laptop/telefoon.

```bash
# 1. Testserver met een eigen database en een ingelogde testspeler (poort 8787)
node scripts/perf/server.js
# 2. In een tweede terminal: alle pagina's meten (JSON-uitvoer in result.json)
RUNS=2 node scripts/perf/bench.js
# Geheugenlek-test (geforceerde GC aan begin en eind)
DUR=20000 node scripts/perf/leak.js
```

Let op: `server.js` maakt `bot.db` aan in de repo-map (staat in .gitignore). Draai het niet naast de echte bot.

Opties (env): `PAGES=spin,slots`, `RUNS`, `IDLE_MS`, `THROTTLE` (default 4), `BASE`, `OUT`.

Kolommen: `kb` overgedragen bytes, `fcp/lcp` (ms), `tbt` blokkerende tijd tijdens laden (ms),
`fps / p95 / jank` framerate in rust, p95-frametijd en frames > 50 ms, `cpu` hoofdthread-belasting in rust,
`L/s` en `S/s` layouts en stijlberekeningen per seconde in rust.
Zonder GPU (zoals in CI/containers) rendert WebGL in software: de fps van de 3D-pagina's is dan veel lager dan op een echte GPU.
