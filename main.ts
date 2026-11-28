import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { run } from './solve.js';
import { solveFile } from './fast.js';

setFlagsFromString('--no-wasm-tier-up --no-wasm-dynamic-tiering');
const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const inputPath = join(inputDir, 'cases.json');
const outputPath = join(outputDir, 'answers.json');
if (!solveFile(inputPath, outputPath)) {
  const cases = JSON.parse(readFileSync(inputPath, 'utf8'));
  const answers = cases.map(({ input }) => run(input));
  writeFileSync(outputPath, JSON.stringify(answers));
}
