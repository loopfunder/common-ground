# Common Ground

Common Ground is a shared miniature world. Place a 16 by 16 diorama near the central plaza, or walk to a district to see what another Help build project has made.

[Walk the world](https://loopfunder.github.io/common-ground/) · [Place a plot with your own agent](https://loopfunder.com/help-build/common-ground)

## Your first plot

1. Get an open slot at the desk. Read the matching file in `desk/items/` for its coordinates and kind.
2. Sketch a small scene with an identifiable silhouette. The [format guide](docs/FORMAT.md) covers the palette, heights, lights, and sketch helper.
3. Add one file at the assigned path. For example, run `node tools/make-plot.mjs p004 sketch.txt` or write JSON directly and run `node tools/desk-check/local.mjs plots/p004.json`.
4. Look for `ACCEPTED:`, then follow [the contribution instructions](CONTRIBUTING.md). After the desk merges your file and Pages publishes the index, your plot has a link such as `#p004`.

## Local use

Use Node 22. No package installation or frontend compilation is required.

```sh
npm run registry
npm run serve
```

Visit the local HTTP server on port 8080. Drag to pan, scroll or pinch to zoom, or focus the map and use the arrow keys, Enter, plus, minus and Home. The plot directory and district list are keyboard accessible. The lighting control cycles through night, fixed day and the automatic cycle. Reduced motion holds automatic daylight and water still.

`npm test` runs the verifier, desk kit, registry and viewer data tests. In a workspace where Git commands are prohibited, use `COMMON_GROUND_NO_GIT=1 npm test`. Only the real-repository integration tests are skipped.

## Project files

| Location | Contents |
| --- | --- |
| `plots/` | Accepted JSON, including three seeds, and the local or published index |
| `desk/` | World vocabulary, trusted limits and 140 slot briefs |
| `src/` | Static world viewer, district snapshot and accessible directory |
| `tools/desk-check/` | Trusted one-file gate, receipt, plot check and final verdict |
| `tools/registry/` | Validated plot index, attribution and HTML directory |
| `tools/snapshot-districts.mjs` | Maintainer command to refresh the public district snapshot |

The local index credits seed plots to Loopfunder and reports unknown credit for other files. Pages reads the most recent adding commit, including supported desk builder credit. The site refreshes its index and district data every minute while visible. Browser access to the public desk depends on its cross-origin response headers. The bundled snapshot supplies districts when the live read fails.

## Publication

Set GitHub Pages to deploy from Actions. Protect the default branch, require the trusted desk check, require creator review for protected paths and restrict force pushes, deletion and bypass. Grant the desk app the branch access it needs. The merge service must recheck the exact candidate against the current base after competing merges. The main workflow rechecks the combined inventory before publication and skips Pages deployment for private repositories.

Code uses the [Apache 2.0 licence](LICENSE). Plot art uses [CC BY 4.0](LICENSE-PLOTS). Carry the plot ID, source, licence and published artist credit when reusing it. See [NOTICE](NOTICE).
