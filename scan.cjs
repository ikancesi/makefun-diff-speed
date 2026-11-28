// Assemble the WebAssembly routines from source so the entry needs only Node.
const i32 = 0x7f;
const local = n => [0x20, n];
const set = n => [0x21, n];
const tee = n => [0x22, n];
const call = n => [0x10, n];
const load = (offset = 0) => [0x28, 2, offset];
const byte = (offset = 0) => [0x2d, 0, offset];
const store = (offset = 0) => [0x36, 2, offset];
const storeByte = (offset = 0) => [0x3a, 0, offset];
const vec = [0xfd, 0, 0, 0];
const splat = [0xfd, 15];
const vecEqual = [0xfd, 35];
const vecOr = [0xfd, 80];
const vecXor = [0xfd, 81];
const vecAny = [0xfd, 83];
const mask = [0xfd, 100];
const eq = 0x46, ne = 0x47, lt = 0x48, ge = 0x4e, gt = 0x4a, zero = 0x45;
const add = 0x6a, sub = 0x6b, mul = 0x6c, and = 0x71, or = 0x72, xor = 0x73;
const shl = 0x74, shr = 0x76, rotr = 0x78, ctz = 0x68, ret = 0x0f;

function leb(num) {
  const bytes = [];
  do {
    const part = num & 127;
    num >>>= 7;
    bytes.push(num === 0 ? part : part | 128);
  } while (num !== 0);
  return bytes;
}

function lit(num) {
  const bytes = [0x41];
  for (;;) {
    const part = num & 127;
    num >>= 7;
    if ((num === 0 && (part & 64) === 0) || (num === -1 && (part & 64) !== 0)) {
      bytes.push(part);
      return bytes;
    }
    bytes.push(part | 128);
  }
}

const wordAt = (ptr, index) => [local(ptr), local(index), lit(2), shl, add];
const readAt = (ptr, index) => [wordAt(ptr, index), load()];
const when = (...ops) => [0x04, 0x40, ops, 0x0b];
const branch = (depth, condition = false) => [condition ? 0x0d : 0x0c, depth];
const loop = (...ops) => [0x02, 0x40, 0x03, 0x40, ops, 0x0b, 0x0b];
const compare = (a, b, op) => [local(a), local(b), op];
const increment = n => [local(n), lit(1), add, set(n)];
const decrement = n => [local(n), lit(1), sub, set(n)];
const put = (p, i, value) => [wordAt(p, i), value, store()];
const choose = (test, yes, no) => [yes, no, test, 0x1b];

// The result points past an escaped LF, or is the complemented closing
// quote position. Every other representation goes through the JSON parser.
const lineEnd = [
  loop(
    local(0), local(1), ge, when(lit(0), ret),
    local(0), lit(16), add, local(1), 0x4c,
    when(
      local(0), vec, tee(4), lit(92), splat, vecEqual,
      local(4), lit(34), splat, vecEqual, vecOr, mask, tee(2), zero,
      when(local(0), lit(16), add, set(0), branch(2)),
      local(0), local(2), ctz, add, set(0),
    ),
    local(0), byte(), tee(3), lit(34), eq, when(local(0), lit(-1), xor, ret),
    local(3), lit(92), eq,
    when(
      local(0), lit(1), add, local(1), ge, when(lit(0), ret),
      local(0), byte(1), tee(3), lit(110), eq, when(local(0), lit(2), add, ret),
      local(3), lit(114), eq, local(3), lit(116), eq, or,
      local(3), lit(92), eq, or, local(3), lit(34), eq, or,
      local(3), lit(98), eq, or, local(3), lit(102), eq, or,
      zero, when(lit(0), ret),
      local(0), lit(2), add, set(0), branch(1),
    ),
    local(3), lit(32), lt, when(lit(0), ret),
    local(0), lit(1), add, set(0), branch(0),
  ),
  lit(0),
];

const sameLine = [
  local(2), lit(16), ge,
  when(
    loop(
      local(0), vec, local(1), vec, vecXor, vecAny, when(lit(0), ret),
      local(2), lit(16), sub, tee(2), lit(16), lt, branch(1, true),
      local(0), lit(16), add, set(0), local(1), lit(16), add, set(1), branch(0),
    ),
    local(2), zero, when(lit(1), ret),
    local(0), local(2), add, vec, local(1), local(2), add, vec, vecXor, vecAny, zero, ret,
  ),
  local(2), lit(4), ge,
  when(
    loop(
      local(0), load(), local(1), load(), ne, when(lit(0), ret),
      local(2), lit(4), sub, tee(2), lit(4), lt, branch(1, true),
      local(0), lit(4), add, set(0), local(1), lit(4), add, set(1), branch(0),
    ),
    local(2), zero, when(lit(1), ret),
    local(0), local(2), add, load(), local(1), local(2), add, load(), eq, ret,
  ),
  lit(1), local(2), lit(3), shl, shl, lit(1), sub,
  local(0), load(), local(1), load(), xor, and, zero,
];

const fingerprint = [
  local(0), load(), set(2),
  local(2), local(1), lit(0x5bd1e995), mul, xor, set(3),
  local(1), lit(4), lt,
  when(
    local(2), lit(1), local(1), lit(3), shl, shl, lit(1), sub, and,
    local(1), lit(0x5bd1e995), mul, xor, set(3),
  ),
  local(1), lit(4), gt,
  when(
    local(3), local(0), local(1), add, lit(4), sub, load(), lit(13), rotr, xor, set(3),
  ),
  local(1), lit(12), ge,
  when(
    local(3), local(0), load(4), lit(0x27d4eb2d), mul, xor,
    local(0), local(1), lit(1), shr, add, load(), lit(0x165667b1), mul, xor, set(3),
  ),
  local(3), lit(-1640531527), mul, tee(3), lit(16), shr, local(3), xor,
];

// Arguments: start, input end, line limit, offsets, IDs, table, representative
// offsets/lengths, uniqueness positions on both sides, result metadata,
// old offsets/IDs/line count, and whether this is the old text.
const START = 0, END = 1, LIMIT = 2, OFFSETS = 3, IDS = 4, TABLE = 5;
const REPRESENTATIVES = 6, LENGTHS = 7, OLD_POS = 8, NEW_POS = 9, META = 10;
const OLD_OFFSETS = 11, OLD_IDS = 12, OLD_COUNT = 13, FIRST = 14;
const pos = 15, count = 16, next = 17, len = 18, id = 19, hash = 20, lastID = 21;
const quote = 22, predicted = 23, source = 24, probe = 25, bare = 26;
const blockEnd = 27, delta = 28, past = 29;
const endOfText = [
  local(META), local(quote), lit(1), add, store(),
  local(META), local(bare), store(4),
  local(count), ret,
];
const markNew = [
  readAt(OLD_POS, id), tee(source), lit(0), gt,
  when(
    wordAt(NEW_POS, id),
    local(count), lit(1), add, lit(-1), readAt(NEW_POS, id), zero, 0x1b, store(),
  ),
];
const consume = [
  local(count), local(LIMIT), ge, when(lit(-1), ret),
  put(IDS, count, local(id)),
  increment(count),
  put(OFFSETS, count, local(next)),
  local(next), set(pos),
];
// The next old line is usually also the next new line. An equal escaped
// block carries its line boundaries as well as its bytes, so we can reuse
// the IDs of all complete lines in it. Leave the last old line to the
// ordinary scanner so a possible bare ending is checked against the quote.
const tryPrediction = [
  local(FIRST), zero,
  local(predicted), local(OLD_COUNT), lit(1), sub, lt, and,
  when(
    readAt(OLD_OFFSETS, predicted), set(source),
    wordAt(OLD_OFFSETS, predicted), load(4), tee(past), local(source), sub, set(len),
    local(source), lit(128), add, tee(blockEnd), local(past), ge,
    local(blockEnd), wordAt(OLD_OFFSETS, OLD_COUNT), lit(4), sub, load(), 0x4c, and,
    local(pos), lit(128), add, local(END), 0x4c, and,
    when(
      local(pos), local(source), lit(128), call(1),
      when(
        local(pos), local(source), sub, set(delta),
        loop(
          local(past), local(blockEnd), gt, branch(1, true),
          readAt(OLD_IDS, predicted), set(id),
          markNew,
          local(past), local(delta), add, set(next),
          consume,
          increment(predicted),
          wordAt(OLD_OFFSETS, predicted), load(4), set(past),
          branch(0),
        ),
        branch(3),
      ),
    ),
    local(pos), local(len), add, tee(next), local(END), 0x4c,
    when(
      local(pos), local(source), local(len), call(1),
      when(
        readAt(OLD_IDS, predicted), set(id),
        markNew,
        consume,
        increment(predicted),
        branch(3),
      ),
    ),
  ),
];
const scan = [
  local(START), set(pos),
  lit(-1), set(bare),
  local(OFFSETS), local(pos), store(),
  local(FIRST),
  when(local(TABLE), lit(0), lit(65536 * 4), [0xfc, 0x0b, 0]),
  loop(
    tryPrediction,
    local(pos), local(END), call(0), tee(next), zero, when(lit(-1), ret),
    local(next), lit(0), lt,
    when(
      local(next), lit(-1), xor, tee(quote), set(next),
      local(pos), local(next), eq, when(endOfText),
      local(count), set(bare),
    ),
    local(next), local(pos), sub, set(len),
    local(count), local(LIMIT), ge, when(lit(-1), ret),
    [
      local(pos), local(len), call(2), lit(65535), and, set(hash),
      loop(
        wordAt(TABLE, hash), tee(probe), load(), tee(id), zero,
        when(
          local(FIRST),
          when(
            local(lastID), lit(1), add, tee(lastID), set(id),
            local(probe), local(id), store(),
            wordAt(REPRESENTATIVES, id), local(pos), store(),
            wordAt(LENGTHS, id), local(len), store(),
            wordAt(OLD_POS, id), local(count), lit(1), add, store(),
            wordAt(NEW_POS, id), lit(0), store(),
          ),
          branch(2),
        ),
        readAt(LENGTHS, id), local(len), eq,
        when(
          local(pos), readAt(REPRESENTATIVES, id), local(len), call(1),
          when(
            local(FIRST),
            when(wordAt(OLD_POS, id), lit(-1), store()),
            branch(3),
          ),
        ),
        local(hash), lit(1), add, lit(65535), and, set(hash), branch(0),
      ),
    ],
    local(FIRST), zero, local(id), zero, zero, and,
    when(
      markNew,
      local(source), lit(0), gt, when(local(source), set(predicted)),
    ),
    consume,
    local(quote), when(endOfText),
    branch(0),
  ),
  lit(-1),
];

// [out, offsets, line, marker, bare line]. Newline escapes already live in
// the source text. Only a bare last line needs the patch's extra marker.
const emitLine = [
  local(0), local(3), storeByte(),
  wordAt(1, 2), tee(5), load(4), local(5), load(), tee(5), sub, set(6),
  local(0), lit(1), add, tee(0), local(5), local(6), [0xfc, 0x0a, 0, 0],
  local(0), local(6), add, set(0),
  local(2), local(4), eq,
  when(
    local(0), lit(0x5c256e5c), store(),
    local(0), lit(110), storeByte(4),
    local(0), lit(5), add, set(0),
  ),
  local(0),
];

// [out, old start, old end, first change, end change, changes, offsets A/B,
// bare line A/B]. Change records contain old position, new position, deletes,
// and inserts, with all coordinates in lines.
const emitHunk = [
  loop(
    local(3), local(4), ge, branch(1, true),
    local(5), local(3), lit(4), shl, add, tee(10), load(), set(11),
    loop(
      local(1), local(11), ge, branch(1, true),
      local(0), local(6), local(1), lit(61), local(8), call(4), set(0),
      local(1), lit(1), add, set(1), branch(0),
    ),
    local(11), local(10), load(8), add, set(11),
    loop(
      local(1), local(11), ge, branch(1, true),
      local(0), local(6), local(1), lit(45), local(8), call(4), set(0),
      local(1), lit(1), add, set(1), branch(0),
    ),
    local(10), load(4), tee(12), local(10), load(12), add, set(11),
    loop(
      local(12), local(11), ge, branch(1, true),
      local(0), local(7), local(12), lit(43), local(9), call(4), set(0),
      local(12), lit(1), add, set(12), branch(0),
    ),
    local(3), lit(1), add, set(3), branch(0),
  ),
  loop(
    local(1), local(2), ge, branch(1, true),
    local(0), local(6), local(1), lit(61), local(8), call(4), set(0),
    local(1), lit(1), add, set(1), branch(0),
  ),
  local(0),
];

// Find the same certified gaps as editChanges. On this path NEW_POS is
// already positive only for a line that occurs exactly once on each side.
// Scratch arrays reuse the dictionary after the last lookup in a case.
const A = 0, B = 1, N = 2, M = 3, MATCH = 4, TAILS = 5, TAIL_X = 6;
const PREV = 7, POTENTIAL = 8, GAPS = 9, MAX_GAPS = 10;
const start = 11, limitA = 12, limitB = 13, x = 14, y = 15, size = 16;
const lo = 17, hi = 18, mid = 19, value = 20, i = 21, endA = 22, endB = 23;
const leftMin = 24, sum = 25, rightMax = 26, trimA = 27, trimB = 28, gaps = 29;

const matchFor = index => [local(MATCH), readAt(A, index), lit(2), shl, add, load(), lit(1), sub];
const trimForward = (ax, by, axEnd, byEnd) => loop(
  compare(ax, axEnd, ge), compare(by, byEnd, ge), or, branch(1, true),
  readAt(A, ax), readAt(B, by), ne, branch(1, true),
  increment(ax), increment(by), branch(0),
);
const trimBackward = (ax, by, axStart, byStart) => loop(
  compare(ax, axStart, 0x4c), compare(by, byStart, 0x4c), or, branch(1, true),
  wordAt(A, ax), lit(4), sub, load(), wordAt(B, by), lit(4), sub, load(), ne, branch(1, true),
  decrement(ax), decrement(by), branch(0),
);
const saveGap = [
  compare(gaps, MAX_GAPS, ge), when(lit(-1), ret),
  local(GAPS), local(gaps), lit(4), shl, add, set(value),
  local(value), local(x), store(),
  local(value), local(endA), store(4),
  local(value), local(y), store(8),
  local(value), local(endB), store(12),
  increment(gaps),
];
const findGaps = [
  trimForward(x, y, N, M),
  local(x), set(start),
  local(N), set(limitA), local(M), set(limitB),
  trimBackward(limitA, limitB, start, start),

  local(limitA), local(start), sub, lit(32), gt,
  local(limitB), local(start), sub, lit(32), gt, and,
  when(
    loop(
      compare(x, limitA, ge), branch(1, true),
      matchFor(x), tee(y), local(start), lt,
      compare(y, limitB, ge), or,
      when(increment(x), branch(1)),
      local(size), tee(hi), lit(0), gt,
      when(
        wordAt(TAILS, size), lit(4), sub, load(), local(y), gt,
        when(
          lit(0), set(lo),
          loop(
            compare(lo, hi, ge), branch(1, true),
            local(lo), local(hi), add, lit(1), shr, tee(mid),
            lit(2), shl, local(TAILS), add, load(), local(y), lt,
            when(local(mid), lit(1), add, set(lo), branch(1)),
            local(mid), set(hi), branch(0),
          ),
        ),
      ),
      local(hi), zero,
      when(put(PREV, x, lit(-1))),
      local(hi), lit(0), gt,
      when(put(PREV, x, [wordAt(TAIL_X, hi), lit(4), sub, load()])),
      put(TAILS, hi, local(y)),
      put(TAIL_X, hi, local(x)),
      compare(hi, size, eq), when(increment(size)),
      increment(x), branch(0),
    ),
    local(size), lit(0), gt,
    when(
      local(size), set(i),
      wordAt(TAIL_X, i), lit(4), sub, load(), set(x),
      loop(
        local(i), zero, branch(1, true),
        decrement(i),
        put(TAILS, i, local(x)),
        put(TAIL_X, i, matchFor(x)),
        readAt(PREV, x), set(x), branch(0),
      ),
      local(start), set(x), local(start), set(y),
      lit(0), set(i),
      loop(
        compare(i, size, gt), branch(1, true),
        choose(compare(i, size, lt), readAt(TAILS, i), local(limitA)), set(endA),
        choose(compare(i, size, lt), readAt(TAIL_X, i), local(limitB)), set(endB),
        trimForward(x, y, endA, endB),
        local(endA), set(trimA), local(endB), set(trimB),
        trimBackward(trimA, trimB, x, y),
        put(PREV, i, local(leftMin)),
        local(sum), local(trimA), local(x), sub, add, local(trimB), local(y), sub, add,
        lit(2), sub, set(sum),
        wordAt(POTENTIAL, i), local(sum), store(4),
        choose(compare(sum, leftMin, lt), local(sum), local(leftMin)), set(leftMin),
        local(endA), lit(1), add, set(x),
        local(endB), lit(1), add, set(y),
        increment(i), branch(0),
      ),
      lit(-2147483648), set(rightMax),
      local(size), set(i),
      loop(
        local(i), zero, branch(1, true),
        decrement(i),
        wordAt(POTENTIAL, i), load(8), set(value),
        choose(compare(value, rightMax, gt), local(value), local(rightMax)), set(rightMax),
        local(rightMax), lit(2), add, readAt(PREV, i), ge,
        when(put(TAILS, i, lit(-1))),
        branch(0),
      ),
    ),
  ),

  local(start), set(x), local(start), set(y),
  lit(0), set(i),
  loop(
    compare(i, size, ge), branch(1, true),
    readAt(TAILS, i), tee(endA), lit(0), ge,
    when(
      readAt(TAIL_X, i), set(endB),
      trimForward(x, y, endA, endB),
      compare(x, endA, ne), compare(y, endB, ne), or, when(saveGap),
      local(endA), lit(1), add, set(x),
      local(endB), lit(1), add, set(y),
    ),
    increment(i), branch(0),
  ),
  local(limitA), set(endA), local(limitB), set(endB),
  trimForward(x, y, endA, endB),
  compare(x, endA, ne), compare(y, endB, ne), or, when(saveGap),
  local(gaps),
];

function concat(parts) {
  return parts.flat(Infinity);
}

function section(code, contents) {
  const bytes = concat(contents);
  return [code, leb(bytes.length), bytes];
}

function functionBody(locals, instructions) {
  const bytes = concat([locals.length, locals, instructions, 0x0b]);
  return [leb(bytes.length), bytes];
}

const str = name => [name.length, [...name].map(char => char.charCodeAt(0))];
const signature = count => [0x60, count, Array(count).fill(i32), 1, i32];

let scanner;
function createScanner(pages) {
  if (scanner === undefined) {
    const binary = concat([
      [0, 97, 115, 109, 1, 0, 0, 0],
      section(1, [6, signature(2), signature(3), signature(15), signature(5), signature(10), signature(11)]),
      section(2, [1, str('env'), str('memory'), 2, 0, 1]),
      section(3, [7, 0, 1, 0, 2, 3, 4, 5]),
      section(7, [3, str('scan'), 0, 3, str('emitHunk'), 0, 5, str('findGaps'), 0, 6]),
      section(10, [
        7,
        functionBody([[2, i32], [1, 0x7b]], lineEnd),
        functionBody([], sameLine),
        functionBody([[2, i32]], fingerprint),
        functionBody([[15, i32]], scan),
        functionBody([[2, i32]], emitLine),
        functionBody([[3, i32]], emitHunk),
        functionBody([[19, i32]], findGaps),
      ]),
    ]);
    scanner = new WebAssembly.Module(Uint8Array.from(binary));
  }
  const memory = new WebAssembly.Memory({ initial: pages });
  const instance = new WebAssembly.Instance(scanner, { env: { memory } });
  return { memory, scan: instance.exports.scan, emitHunk: instance.exports.emitHunk, findGaps: instance.exports.findGaps };
}

module.exports = { createScanner };
