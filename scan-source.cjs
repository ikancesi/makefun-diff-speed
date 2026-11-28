// Assemble the WebAssembly routines from source so the entry needs only Node.
const i32 = 0x7f;
const local = n => [0x20, n];
const set = n => [0x21, n];
const tee = n => [0x22, n];
const call = n => [0x10, n];
const load = (offset = 0) => [0x28, 2, offset];
const byte = (offset = 0) => [0x2d, 0, offset];
const half = (offset = 0) => [0x2f, 1, offset];
const store = (offset = 0) => [0x36, 2, offset];
const storeByte = (offset = 0) => [0x3a, 0, offset];
const storeHalf = (offset = 0) => [0x3b, 1, offset];
const vec = [0xfd, 0, 0, 0];
const vecAt = offset => [0xfd, 0, 0, offset];
const splat = [0xfd, 15];
const vecEqual = [0xfd, 35];
const vecOr = [0xfd, 80];
const vecXor = [0xfd, 81];
const vecAny = [0xfd, 83];
const mask = [0xfd, 100];
const eq = 0x46, ne = 0x47, lt = 0x48, ge = 0x4e, gt = 0x4a, zero = 0x45;
const add = 0x6a, sub = 0x6b, mul = 0x6c, and = 0x71, or = 0x72, xor = 0x73;
const shl = 0x74, shr = 0x76, rotr = 0x78, ctz = 0x68, ret = 0x0f;
const div = 0x6e, rem = 0x70;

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
const idAt = (ptr, index) => [local(ptr), local(index), lit(1), shl, add];
const readID = (ptr, index) => [idAt(ptr, index), half()];
const putID = (ptr, index, value) => [idAt(ptr, index), value, storeHalf()];
const when = (...ops) => [0x04, 0x40, ops, 0x0b];
const whenElse = (yes, no) => [0x04, 0x40, yes, 0x05, no, 0x0b];
const branch = (depth, condition = false) => [condition ? 0x0d : 0x0c, depth];
const loop = (...ops) => [0x02, 0x40, 0x03, 0x40, ops, 0x0b, 0x0b];
const compare = (a, b, op) => [local(a), local(b), op];
const increment = n => [local(n), lit(1), add, set(n)];
const decrement = n => [local(n), lit(1), sub, set(n)];
const put = (p, i, value) => [wordAt(p, i), value, store()];
const choose = (test, yes, no) => [yes, no, test, 0x1b];

// The result points past an escaped LF, or is the complemented closing
// quote position. Every other representation goes through the JSON parser.
const specialBytes = offset => [
  local(0), vecAt(offset), tee(4), lit(92), splat, vecEqual,
  local(4), lit(34), splat, vecEqual, vecOr, mask,
];
const lineEnd = [
  loop(
    local(0), local(1), ge, when(lit(0), ret),
    local(0), lit(32), add, local(1), 0x4c,
    whenElse(
      [
        specialBytes(0), specialBytes(16), lit(16), shl, or, tee(2), zero,
        when(local(0), lit(32), add, set(0), branch(2)),
        local(0), local(2), ctz, add, set(0),
      ],
      [
        local(0), lit(16), add, local(1), 0x4c,
        when(
          specialBytes(0), tee(2), zero,
          when(local(0), lit(16), add, set(0), branch(3)),
          local(0), local(2), ctz, add, set(0),
        ),
      ],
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
  loop(
    local(2), lit(32), lt, branch(1, true),
    local(0), vec, local(1), vec, vecXor,
    local(0), vecAt(16), local(1), vecAt(16), vecXor, vecOr, vecAny,
    when(lit(0), ret),
    local(0), lit(32), add, set(0), local(1), lit(32), add, set(1),
    local(2), lit(32), sub, set(2), branch(0),
  ),
  local(2), zero, when(lit(1), ret),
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
const blockEnd = 27, delta = 28, past = 29, tag = 30, entry = 31;
const searchAt = 32, maskBase = 33, event = 34, eventCode = 35, cachedEnd = 36;
const blockVector = 37, pendingMask = 38;
const endOfText = [
  local(META), local(quote), lit(1), add, store(),
  local(META), local(bare), store(4),
  local(count), ret,
];
const markNew = [
  readAt(OLD_POS, id), tee(source), lit(0), gt,
  when(
    idAt(NEW_POS, source), lit(2), sub, tee(probe),
    local(count), lit(1), add, lit(-1), local(probe), half(), zero, 0x1b, storeHalf(),
  ),
];
const consume = [
  local(count), local(LIMIT), ge, when(lit(-1), ret),
  putID(IDS, count, local(id)),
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
          readID(OLD_IDS, predicted), set(id),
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
        readID(OLD_IDS, predicted), set(id),
        markNew,
        consume,
        increment(predicted),
        branch(3),
      ),
    ),
  ),
];

const eventBits = offset => [
  local(maskBase), vecAt(offset), tee(blockVector), lit(92), splat, vecEqual,
  local(blockVector), lit(34), splat, vecEqual, vecOr, mask,
];

// Keep the event mask across lines. A block with several short lines is
// scanned once. Advancing past an escape clears the escaped character too.
const oldLineEnd = [
  local(pos), set(searchAt),
  loop(
    compare(searchAt, cachedEnd, ge),
    when(
      local(searchAt), lit(64), add, local(END), gt,
      when(local(searchAt), local(END), call(0), set(next), branch(3)),
      local(searchAt), set(maskBase),
      local(searchAt), lit(64), add, set(cachedEnd),
      eventBits(0), eventBits(16), lit(16), shl, or, 0xad,
      eventBits(32), eventBits(48), lit(16), shl, or, 0xad,
      [0x42, 32], 0x86, 0x84, set(pendingMask),
    ),
    local(pendingMask), [0x42, 0x7f], local(searchAt), local(maskBase), sub, 0xad,
    0x86, 0x83, tee(pendingMask), 0x50,
    when(local(cachedEnd), set(searchAt), branch(1)),
    local(maskBase), local(pendingMask), 0x7a, 0xa7, add, tee(event),
    byte(), lit(34), eq,
    when(local(event), lit(-1), xor, set(next), branch(2)),
    local(event), lit(1), add, local(END), ge,
    when(lit(0), set(next), branch(2)),
    local(event), byte(1), tee(eventCode), lit(110), eq,
    when(local(event), lit(2), add, set(next), branch(2)),
    local(eventCode), lit(114), eq, local(eventCode), lit(116), eq, or,
    local(eventCode), lit(92), eq, or, local(eventCode), lit(34), eq, or,
    local(eventCode), lit(98), eq, or, local(eventCode), lit(102), eq, or,
    zero, when(lit(0), set(next), branch(2)),
    local(event), lit(2), add, set(searchAt), branch(0),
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
    local(FIRST), whenElse(oldLineEnd, [local(pos), local(END), call(0), set(next)]),
    local(next), zero, when(lit(-1), ret),
    local(next), lit(0), lt,
    when(
      local(next), lit(-1), xor, tee(quote), set(next),
      local(pos), local(next), eq, when(endOfText),
      local(count), set(bare),
    ),
    local(next), local(pos), sub, set(len),
    local(count), local(LIMIT), ge, when(lit(-1), ret),
    [
      local(pos), local(len), call(2), tee(hash), lit(-65536), and, set(tag),
      local(hash), lit(65535), and, set(hash),
      loop(
        wordAt(TABLE, hash), tee(probe), load(), tee(entry), lit(65535), and, tee(id), zero,
        when(
          local(FIRST),
          when(
            local(lastID), lit(1), add, tee(lastID), set(id),
            local(probe), local(id), local(tag), or, store(),
            wordAt(REPRESENTATIVES, id), local(pos), store(),
            wordAt(LENGTHS, id), local(len), store(),
            wordAt(OLD_POS, id), local(count), lit(1), add, store(),
          ),
          branch(2),
        ),
        local(entry), lit(-65536), and, local(tag), eq,
        readAt(LENGTHS, id), local(len), eq, and,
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
    local(FIRST), when(putID(NEW_POS, count, lit(0))),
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

const matchFor = index => [readID(MATCH, index), lit(1), sub];
const trimForward = (ax, by, axEnd, byEnd) => loop(
  compare(ax, axEnd, ge), compare(by, byEnd, ge), or, branch(1, true),
  readID(A, ax), readID(B, by), ne, branch(1, true),
  increment(ax), increment(by), branch(0),
);
const trimBackward = (ax, by, axStart, byStart) => loop(
  compare(ax, axStart, 0x4c), compare(by, byStart, 0x4c), or, branch(1, true),
  idAt(A, ax), lit(2), sub, half(), idAt(B, by), lit(2), sub, half(), ne, branch(1, true),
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
    // Emit the old positions into a packed list; an ineligible candidate
    // leaves the cursor in place and is overwritten by the next candidate.
    loop(
      compare(x, limitA, ge), branch(1, true),
      put(POTENTIAL, gaps, local(x)),
      matchFor(x), set(y),
      local(gaps), compare(y, start, ge), compare(y, limitB, lt), and, add, set(gaps),
      local(x), lit(2), add, set(x), branch(0),
    ),
    loop(
      compare(i, gaps, ge), branch(1, true),
      readAt(POTENTIAL, i), set(x),
      matchFor(x), set(y),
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
      increment(i), branch(0),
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
  lit(0), set(i), lit(0), set(gaps),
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

// Append a change to the packed output, merging contiguous edits so the
// formatter can emit all deletions before all insertions in a change run.
const appendChange = [
  local(1), lit(0), gt,
  when(
    local(0), local(1), lit(1), sub, lit(4), shl, add, tee(7),
    load(), local(7), load(8), add, local(2), eq,
    local(7), load(4), local(7), load(12), add, local(3), eq, and,
    when(
      local(7), local(7), load(8), local(4), add, store(8),
      local(7), local(7), load(12), local(5), add, store(12),
      local(1), ret,
    ),
  ),
  compare(1, 6, ge), when(lit(-1), ret),
  local(0), local(1), lit(4), shl, add, set(7),
  local(7), local(2), store(),
  local(7), local(3), store(4),
  local(7), local(4), store(8),
  local(7), local(5), store(12),
  local(1), lit(1), add,
];

const MAX_DEPTH = 512;
const traceSize = (MAX_DEPTH + 1) * (MAX_DEPTH + 2) / 2 * 4;
const moveSize = MAX_DEPTH * 16;

// Myers frontier and recovery for an already trimmed certified gap.
// Arguments: line IDs A/B, endpoints A/B, changes, count/cap, trace, moves.
const wa = 0, wb = 1, xLo = 2, xHi = 3, yLo = 4, yHi = 5;
const changes = 6, written = 7, capacity = 8, trace = 9, moves = 10;
const nx = 11, ny = 12, depth = 13, column = 14, diagonal = 15, row = 16, prev = 17;
const atX = 18, atY = 19, deletion = 20, insertion = 21, oldAt = 22, newAt = 23;
const move = 24, remaining = 25, isDelete = 26, cursor = 27;

const candidates = [
  local(column), lit(1), shl, local(depth), sub, set(diagonal),
  lit(-1), set(deletion), lit(-1), set(insertion),
  local(column), lit(0), gt,
  when(
    local(trace), local(prev), local(column), add, lit(2), shl, add, lit(4), sub, load(), set(atX),
    local(atX), lit(0), ge, compare(atX, nx, lt), and,
    when(local(atX), lit(1), add, set(deletion)),
  ),
  compare(column, depth, lt),
  when(
    local(trace), local(prev), local(column), add, lit(2), shl, add, load(), set(atX),
    local(atX), lit(0), ge,
    local(atX), local(diagonal), sub, local(ny), 0x4c, and,
    when(local(atX), set(insertion)),
  ),
];

const recover = [
  local(depth), set(remaining),
  local(row), set(prev),
  loop(
    local(depth), zero, branch(1, true),
    local(prev), local(depth), sub, set(prev),
    candidates,
    compare(deletion, insertion, ge), tee(isDelete),
    when(
      local(deletion), lit(1), sub, tee(atX), local(diagonal), sub, lit(1), add, set(atY),
      decrement(column),
    ),
    local(isDelete), zero,
    when(local(insertion), tee(atX), local(diagonal), sub, lit(1), sub, set(atY)),
    decrement(depth),
    local(moves), local(depth), lit(4), shl, add, set(move),
    local(move), local(xLo), local(atX), add, store(),
    local(move), local(yLo), local(atY), add, store(4),
    local(move), local(isDelete), store(8),
    branch(0),
  ),
  loop(
    compare(depth, remaining, ge), branch(1, true),
    local(moves), local(depth), lit(4), shl, add, set(move),
    local(changes), local(written), local(move), load(), local(move), load(4),
    local(move), load(8), tee(isDelete), local(isDelete), zero, local(capacity),
    call(7), tee(written), lit(0), lt, when(lit(-1), ret),
    increment(depth), branch(0),
  ),
  local(written), ret,
];

const solveGap = [
  local(xHi), local(xLo), sub, tee(nx), zero,
  local(yHi), local(yLo), sub, tee(ny), zero, or,
  when(local(changes), local(written), local(xLo), local(yLo), local(nx), local(ny),
    local(capacity), call(7), ret),
  local(trace), lit(0), store(),
  lit(1), set(row), lit(1), set(depth),
  loop(
    local(depth), lit(MAX_DEPTH), gt, branch(1, true),
    lit(0), set(column),
    loop(
      compare(column, depth, gt), branch(1, true),
      candidates,
      choose(compare(deletion, insertion, ge), local(deletion), local(insertion)), set(atX),
      local(atX), lit(0), ge,
      when(
        local(atX), local(diagonal), sub, set(atY),
        local(xLo), local(atX), add, set(oldAt), local(yLo), local(atY), add, set(newAt),
        loop(
          compare(oldAt, xHi, ge), compare(newAt, yHi, ge), or, branch(1, true),
          readID(wa, oldAt), readID(wb, newAt), ne, branch(1, true),
          increment(oldAt), increment(newAt), branch(0),
        ),
        compare(oldAt, xHi, eq), compare(newAt, yHi, eq), and, when(recover),
        local(oldAt), local(xLo), sub, set(atX),
      ),
      local(row), local(column), add, set(cursor),
      put(trace, cursor, local(atX)),
      increment(column), branch(0),
    ),
    local(row), set(prev),
    increment(depth),
    local(row), local(depth), add, set(row), branch(0),
  ),
  lit(-1),
];

const solveGaps = [
  loop(
    compare(8, 3, ge), branch(1, true),
    local(2), local(8), lit(4), shl, add, set(9),
    local(0), local(1), local(9), load(), local(9), load(4), local(9), load(8), local(9), load(12),
    local(4), local(10), local(5), local(6), local(7),
    call(8), tee(10), lit(0), lt, when(lit(-1), ret),
    increment(8), branch(0),
  ),
  local(10),
];

const writeUint = [
  lit(1), set(2),
  loop(
    local(1), local(2), div, lit(10), lt, branch(1, true),
    local(2), lit(10), mul, set(2), branch(0),
  ),
  loop(
    local(0), local(1), local(2), div, lit(10), rem, lit(48), add, storeByte(),
    increment(0),
    local(2), lit(10), div, tee(2), zero, branch(1, true),
    branch(0),
  ),
  local(0),
];

function writeText(destination, value) {
  const ops = [];
  let i = 0;
  for (; i + 4 <= value.length; i += 4) {
    const word = value.charCodeAt(i) | value.charCodeAt(i + 1) << 8
      | value.charCodeAt(i + 2) << 16 | value.charCodeAt(i + 3) << 24;
    ops.push(local(destination), lit(word), store(i));
  }
  for (; i < value.length; i++) ops.push(local(destination), lit(value.charCodeAt(i)), storeByte(i));
  ops.push(local(destination), lit(value.length), add, set(destination));
  return ops;
}

// Serialize directly to JSON since the file scanner preserves the raw escapes.
const output = 0, bound = 1, oCount = 2, nCount = 3, oLines = 4, nLines = 5;
const records = 6, recordCount = 7, oBare = 8, nBare = 9;
const rowIndex = 10, first = 11, last = 12, hunkCount = 13, deletes = 14, inserts = 15;
const lastEnd = 16, cell = 17, o = 18, n = 19, oBegin = 20, oEnd = 21, nBegin = 22, nEnd = 23;
const before = 24, after = 25, extra = 26;
const changeAt = index => [local(records), local(index), lit(4), shl, add];
const writeNumber = value => [local(output), value, call(10), set(output)];
const patch = [
  local(bound), local(output), sub, lit(128), lt, when(lit(-1), ret),
  lit(-7), set(lastEnd),
  loop(
    compare(rowIndex, recordCount, ge), branch(1, true),
    changeAt(rowIndex), tee(cell), load(), tee(o), local(lastEnd), sub, lit(6), gt,
    when(increment(hunkCount)),
    local(o), local(cell), load(8), tee(extra), add, set(lastEnd),
    local(deletes), local(extra), add, set(deletes),
    local(inserts), local(cell), load(12), add, set(inserts),
    increment(rowIndex), branch(0),
  ),
  writeText(output, '"makefun-diff/1 old='), writeNumber(local(oCount)),
  writeText(output, ' new='), writeNumber(local(nCount)),
  writeText(output, ' hunks='), writeNumber(local(hunkCount)),
  writeText(output, ' deleted='), writeNumber(local(deletes)),
  writeText(output, ' inserted='), writeNumber(local(inserts)), writeText(output, '\\n'),
  loop(
    compare(first, recordCount, ge), branch(1, true),
    local(first), set(last),
    changeAt(last), tee(cell), load(), tee(o), local(cell), load(8), add, set(lastEnd),
    choose([local(o), lit(3), lt], local(o), lit(3)), set(before),
    local(o), local(before), sub, set(oBegin),
    local(cell), load(4), local(before), sub, set(nBegin),
    loop(
      local(last), lit(1), add, tee(rowIndex), local(recordCount), ge, branch(1, true),
      changeAt(rowIndex), tee(extra), load(), tee(o), local(lastEnd), sub, lit(6), gt, branch(1, true),
      local(o), local(extra), load(8), add, set(lastEnd),
      local(extra), set(cell),
      local(rowIndex), set(last), branch(0),
    ),
    local(oCount), local(lastEnd), sub, set(extra),
    choose([local(extra), lit(3), lt], local(extra), lit(3)), set(after),
    local(lastEnd), local(after), add, set(oEnd),
    local(cell), load(4), local(cell), load(12), add, local(after), add, set(nEnd),
    readAt(oLines, oEnd), readAt(oLines, oBegin), sub,
    readAt(nLines, nEnd), readAt(nLines, nBegin), sub, add,
    local(oEnd), local(oBegin), sub, add, local(nEnd), local(nBegin), sub, add, lit(96), add,
    local(bound), local(output), sub, gt, when(lit(-1), ret),
    writeText(output, '@ '), writeNumber([local(oBegin), lit(1), add]),
    writeText(output, ' '), writeNumber([local(oEnd), local(oBegin), sub]),
    writeText(output, ' '), writeNumber([local(nBegin), lit(1), add]),
    writeText(output, ' '), writeNumber([local(nEnd), local(nBegin), sub]),
    writeText(output, '\\n'),
    local(output), local(oBegin), local(oEnd),
    local(first), local(rowIndex), local(records), local(oLines), local(nLines), local(oBare), local(nBare),
    call(5), set(output),
    local(rowIndex), set(first), branch(0),
  ),
  writeText(output, '"'),
  local(output),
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

function assembleScanner() {
  return Uint8Array.from(concat([
    [0, 97, 115, 109, 1, 0, 0, 0],
    section(1, [8, signature(2), signature(3), signature(15), signature(5), signature(10), signature(11),
      signature(7), signature(8)]),
    section(2, [1, str('env'), str('memory'), 2, 0, 1]),
    section(3, [12, 0, 1, 0, 2, 3, 4, 5, 6, 5, 7, 0, 4]),
    section(7, [4, str('scan'), 0, 3, str('findGaps'), 0, 6, str('solveGaps'), 0, 9, str('patch'), 0, 11]),
    section(10, [
      12,
      functionBody([[2, i32], [1, 0x7b]], lineEnd),
      functionBody([], sameLine),
      functionBody([[2, i32]], fingerprint),
      functionBody([[22, i32], [1, 0x7b], [1, 0x7e]], scan),
      functionBody([[2, i32]], emitLine),
      functionBody([[3, i32]], emitHunk),
      functionBody([[19, i32]], findGaps),
      functionBody([[1, i32]], appendChange),
      functionBody([[17, i32]], solveGap),
      functionBody([[3, i32]], solveGaps),
      functionBody([[1, i32]], writeUint),
      functionBody([[17, i32]], patch),
    ]),
  ]));
}

module.exports = { assembleScanner, traceSize, moveSize };
