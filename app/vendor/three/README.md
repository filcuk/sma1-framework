# three (vendored)

Pinned **0.188.0** browser ESM files from the `three` package:

- `three.module.min.js` — core Three.js runtime
- `three.core.min.js` — core module required by the browser module build
- `OrbitControls.js` — orbit, zoom, and pan controls

Pages using `OrbitControls.js` must define an import map before their module
scripts:

```html
<script type="importmap">
  {
    "imports": {
      "three": "./app/vendor/three/three.module.min.js"
    }
  }
</script>
```

## Refresh

Three.js stopped publishing `*.min.js` builds in r186
([mrdoob/three.js#33893](https://github.com/mrdoob/three.js/pull/33893)); the
upstream-recommended source is jsDelivr's on-the-fly Terser minification of the
published `build/*.js` files.

```bash
curl -fsSL -o three.module.min.js https://cdn.jsdelivr.net/npm/three@<version>/build/three.module.min.js
curl -fsSL -o three.core.min.js   https://cdn.jsdelivr.net/npm/three@<version>/build/three.core.min.js
# Only local edit: point the module build at the minified core file
sed -i 's#"\./three\.core\.js"#"./three.core.min.js"#g' three.module.min.js
npm pack three@<version>
# extract package/examples/jsm/controls/OrbitControls.js (unminified, unmodified)
# then copy all three files into app/vendor/three/ and bump THREE_VERSION
```

Three.js is distributed under the MIT license. See `DISCLAIMER.md`.
