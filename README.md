# makefun-diff-speed

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/ikancesi/makefun-diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/ikancesi/makefun-diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

An exact drop-in for makefun-diff 1.0.0. It scans JSON with WebAssembly SIMD128, compacts the candidates for a longest increasing subsequence, and uses certified anchors to split the greedy Myers search. The file driver runs most gaps directly in WebAssembly and uses the same exact tie-breaking in its JavaScript fallback.

## Run it

Use Node.js 22. Put the kit's `cases.json` in the input directory and create the output directory.

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

The harness uses `/input` and `/output` by default. The `run({ old, new })` export from `solve.js` also accepts a pair of strings directly.

## Reproduce the WebAssembly module

`scan-source.cjs` assembles the readable instruction definitions. The following commands generate the optimized bytes embedded in `scan.cjs`. Running the entry requires only Node.

```sh
node -e "require('node:fs').writeFileSync('scanner.raw.wasm', require('./scan-source.cjs').assembleScanner())"
npx --yes --package=binaryen@132.0.0 wasm-opt scanner.raw.wasm -O4 --enable-simd --enable-bulk-memory --strip-debug -o scanner.opt.wasm
```

Built for a coding bounty on [make.fun](https://make.fun/).
