const { setFlagsFromString } = require('node:v8');
setFlagsFromString('--no-wasm-tier-up --no-wasm-dynamic-tiering --wasm-lazy-compilation');

const { solveFile } = require('./fast.cjs');
const input = `${process.env.MAKEFUN_INPUT_DIR ?? '/input'}/cases.json`;
const output = `${process.env.MAKEFUN_OUTPUT_DIR ?? '/output'}/answers.json`;
if (!solveFile(input, output)) {
  const { readFileSync, writeFileSync } = require('node:fs');
  const { run } = require('./engine.cjs');
  const cases = JSON.parse(readFileSync(input, 'utf8'));
  writeFileSync(output, JSON.stringify(cases.map(({ input }) => run(input))));
}
