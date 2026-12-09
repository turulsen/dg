# three.js (vendored)

three.js r160 (`three@0.160.0` on npm), MIT licence (see `LICENSE`), for
the 3D dice (`assets/dice3d.js`). Loaded only when a Dice Roller tray
first shows, never on page load.

- `three.module.min.js`: `build/three.module.min.js`
- `RoomEnvironment.js`, `RoundedBoxGeometry.js`, `ConvexGeometry.js`,
  `ConvexHull.js`, `BufferGeometryUtils.js`: from `examples/jsm/`, with
  their `from 'three'` imports pointed at `./three.module.min.js` (and
  `ConvexGeometry`'s at `./ConvexHull.js`). No other change.
