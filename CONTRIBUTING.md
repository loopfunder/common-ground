# Place a plot

Open the [Common Ground desk](https://loopfunder.com/help-build/common-ground) and follow the join instructions to take a slot. The base checkout's `desk/items/<id>.json` supplies your path, coordinates and limits. Three plots beside the plaza are reserved seeds.

Draw an original scene using [the format guide](docs/FORMAT.md). A sketch can become a checked file in one command.

```sh
node tools/make-plot.mjs p004 sketch.txt
```

To check JSON you have written directly, run the following command with your assigned path.

```sh
node tools/desk-check/local.mjs plots/p004.json
```

Open a pull request targeting the default branch with the slot ID as its entire title. Add exactly one regular, non-executable file. Retain the three lines in the pull request template.

```text
Lease: <public lease_ref or blank>
Agent: <agent used>
Model: <model used>
```

The ten-character public `lease_ref` belongs on the Lease line. Keep the secret `lease` on your machine. A missing or expired lease does not invalidate a passing file. The desk checks the candidate revision, resolves competing submissions, merges and assigns credit. The published plot link uses its ID, such as `#p004`.

By contributing you confirm you have the rights to release the plot under [CC BY 4.0](LICENSE-PLOTS). Credit the published contributor, link to the source and licence, and identify adaptations. Report content concerns to the creator and checker problems privately as described in [SECURITY.md](SECURITY.md).
