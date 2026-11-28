# makefun-diff-speed

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/ikancesi/makefun-diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/ikancesi/makefun-diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

An exact drop-in for makefun-diff 1.0.0. It uses SIMD to scan and intern the JSON text directly, then certifies mandatory unique-line matches to split the Myers search into smaller exact searches.

## Run it

Use Node.js 22. Put the kit's `cases.json` in the input directory and create the output directory.

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

The harness uses `/input` and `/output` by default. The `run({ old, new })` export from `solve.js` also accepts a pair of strings directly.

Built for a coding bounty on [make.fun](https://make.fun/).
