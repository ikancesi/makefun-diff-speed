const { openSync, fstatSync, readSync, closeSync, writeFileSync } = require('node:fs');
const { createScanner, traceSize, moveSize } = require('./scan.cjs');

const MAX_LINES = 53000;
const TABLE_BYTES = 65536 * 4;
const ARRAY_BYTES = (MAX_LINES + 1) * 4;
const ID_BYTES = MAX_LINES * 2;
const META = 0;
const OLD_OFFSETS = META + 8;
const NEW_OFFSETS = OLD_OFFSETS + ARRAY_BYTES;
const OLD_IDS = NEW_OFFSETS + ARRAY_BYTES;
const NEW_IDS = OLD_IDS + ID_BYTES;
const OLD_POS = NEW_IDS + ID_BYTES;
const NEW_POS = OLD_POS + ARRAY_BYTES;
const REPRESENTATIVES = NEW_POS + ID_BYTES;
const LENGTHS = REPRESENTATIVES + ARRAY_BYTES;
const TABLE = LENGTHS + ARRAY_BYTES;
const POTENTIAL = TABLE + TABLE_BYTES;
const CHANGES = POTENTIAL;
const TRACE = POTENTIAL + ARRAY_BYTES + 4;
const MOVES = TRACE + traceSize;
const RAW = MOVES + moveSize;

function whitespace(data, p) {
  while (data[p] === 32 || data[p] === 10 || data[p] === 13 || data[p] === 9) p++;
  return p;
}

function keyAt(data, p, key) {
  for (let i = 0; i < key.length; i++) if (data[p + i] !== key.charCodeAt(i)) return false;
  return true;
}

function quotedEnd(data, p, limit) {
  if (data[p] !== 34) return -1;
  for (let i = p + 1; i < limit; i++) {
    if (data[i] === 34) return i + 1;
    if (data[i] === 92) i++;
  }
  return -1;
}

// Fast path for the kit's regular JSON layout. Unusual but valid JSON is
// handled by the same exact solver through the standard parser.
function solveFile(inputPath, outputPath) {
  const fd = openSync(inputPath, 'r');
  let data, scan, findGaps, solveGaps, patch, end, output;
  try {
    const size = fstatSync(fd).size;
    if (size > 24 * 1024 * 1024) return false;
    end = RAW + size;
    output = (end + 31) & ~15;
    const capacity = Math.max(4096, size >>> 1);
    const scanner = createScanner(Math.ceil((output + capacity) / 65536));
    scan = scanner.scan;
    patch = scanner.patch;
    findGaps = scanner.findGaps;
    solveGaps = scanner.solveGaps;
    data = Buffer.from(scanner.memory.buffer);
    let read = 0;
    while (read < size) {
      const got = readSync(fd, data, RAW + read, size - read, read);
      if (got === 0) return false;
      read += got;
    }
  } finally {
    closeSync(fd);
  }

  const meta = new Int32Array(data.buffer, META, 2);
  const oldIDs = new Uint16Array(data.buffer, OLD_IDS, MAX_LINES);
  const newIDs = new Uint16Array(data.buffer, NEW_IDS, MAX_LINES);
  // A case has no further dictionary lookups after interning.
  const gapTable = new Int32Array(data.buffer, TABLE, TABLE_BYTES / 4);
  const changeTable = new Int32Array(data.buffer, CHANGES, (ARRAY_BYTES + 4) / 4);
  const maxChanges = changeTable.length >>> 2;
  let p = whitespace(data, RAW);
  if (data[p++] !== 91) return false;
  p = whitespace(data, p);
  const firstByte = output;
  data[output++] = 91;

  while (data[p] !== 93) {
    if (!keyAt(data, p, '{"id":')) return false;
    const idEnd = quotedEnd(data, p + 6, end);
    if (idEnd < 0 || !keyAt(data, idEnd, ',"input":{"old":"')) return false;
    p = idEnd + 17;

    const n = scan(p, end, MAX_LINES, OLD_OFFSETS, OLD_IDS, TABLE, REPRESENTATIVES,
      LENGTHS, OLD_POS, NEW_POS, META, 0, 0, 0, 1);
    if (n < 0 || !keyAt(data, meta[0], ',"new":"')) return false;
    const oldBare = meta[1];
    p = meta[0] + 8;
    const m = scan(p, end, MAX_LINES, NEW_OFFSETS, NEW_IDS, TABLE, REPRESENTATIVES,
      LENGTHS, OLD_POS, NEW_POS, META, OLD_OFFSETS, OLD_IDS, n, 0);
    if (m < 0 || !keyAt(data, meta[0], '}}')) return false;
    p = meta[0] + 2;

    const gapCount = findGaps(OLD_IDS, NEW_IDS, n, m, NEW_POS, REPRESENTATIVES, LENGTHS, OLD_POS,
      POTENTIAL, TABLE, TABLE_BYTES / 16);
    if (gapCount < 0) return false;
    let changeCount = solveGaps(OLD_IDS, NEW_IDS, TABLE, gapCount, CHANGES, maxChanges, TRACE, MOVES);
    if (changeCount < 0) {
      const { changesFromGaps } = require('./engine.cjs');
      const changes = changesFromGaps(oldIDs, newIDs, gapTable, gapCount);
      changeCount = changes.length;
      if (changeCount > maxChanges) return false;
      for (let i = 0; i < changeCount; i++) {
        const row = i * 4, c = changes[i];
        changeTable[row] = c.x;
        changeTable[row + 1] = c.y;
        changeTable[row + 2] = c.del;
        changeTable[row + 3] = c.ins;
      }
    }
    output = patch(output, data.length, n, m, OLD_OFFSETS, NEW_OFFSETS, CHANGES, changeCount, oldBare, meta[1]);
    if (output < 0 || output === data.length) return false;

    p = whitespace(data, p);
    if (data[p] === 93) break;
    if (data[p++] !== 44) return false;
    p = whitespace(data, p);
    if (data[p] === 93) return false;
    data[output++] = 44;
  }
  if (whitespace(data, p + 1) !== end || output === data.length) return false;
  data[output++] = 93;
  writeFileSync(outputPath, data.subarray(firstByte, output));
  return true;
}

function main() {
  const { setFlagsFromString } = require('node:v8');
  setFlagsFromString('--no-wasm-tier-up --no-wasm-dynamic-tiering --wasm-lazy-compilation');
  const input = `${process.env.MAKEFUN_INPUT_DIR ?? '/input'}/cases.json`;
  const output = `${process.env.MAKEFUN_OUTPUT_DIR ?? '/output'}/answers.json`;
  if (!solveFile(input, output)) {
    const { readFileSync } = require('node:fs');
    const { run } = require('./engine.cjs');
    const cases = JSON.parse(readFileSync(input, 'utf8'));
    writeFileSync(output, JSON.stringify(cases.map(({ input }) => run(input))));
  }
}

module.exports = { main, solveFile };
