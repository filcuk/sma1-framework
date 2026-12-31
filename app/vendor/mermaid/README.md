# mermaid (vendored)

Pinned **13.0.0** browser ESM runtime from the package `dist/`:

- `mermaid.esm.min.mjs` — entry (lazy-loads diagram chunks)
- `chunks/*.mjs` — diagram and shared chunks (top-level `dist/chunks/*.mjs`
  only; `dist/chunks/esm/` belongs to the unminified build and is not needed)

Import with a **relative** path from app modules, e.g.
`../vendor/mermaid/mermaid.esm.min.mjs`. Chunks resolve next to the entry via
`import.meta.url` (needs a local server or GitHub Pages); nothing is fetched
from a CDN.

The plain `mermaid` package does not include the optional browser plugins
(`html-labels`, `icons`, `interactions`, `math`, ELK / tidy-tree / grid
layouts) that ship in `@mermaid-js/mermaid-max`.

## Refresh

```bash
npm pack mermaid@<version>
# extract package/dist/mermaid.esm.min.mjs → app/vendor/mermaid/
# extract package/dist/chunks/*.mjs (top level only) → app/vendor/mermaid/chunks/
# delete chunks no longer shipped; omit *.map, *.d.ts, chunks/esm/
```

## Trimming

- Prefer removing this whole directory with the diagram component via **finalize-app** when unused.
- At runtime Mermaid only fetches diagram-type chunks that are needed.
- Advanced: deleting unused `diagram-*.mjs` files shrinks the checkout but those
  diagram types will fail to load. Do not delete shared `chunk-*.mjs` or
  `mermaid-base-*.mjs` files. The `diagram-*-language.mjs` files are not loaded
  by the browser runtime.

See `app/components/diagram.js` for the version constant and host API.
