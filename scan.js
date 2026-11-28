// Assemble the four WebAssembly routines from source so the entry needs only Node.
const i32 = 0x7f;
const local = n => [0x20, n];
const set = n => [0x21, n];
const tee = n => [0x22, n];
const call = n => [0x10, n];
const load = (offset = 0) => [0x28, 2, offset];
const byte = (offset = 0) => [0x2d, 0, offset];
const store = (offset = 0) => [0x36, 2, offset];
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
const endOfText = [
  local(META), local(quote), lit(1), add, store(),
  local(META), local(bare), store(4),
  local(count), ret,
];
const scan = [
  local(START), set(pos),
  lit(-1), set(bare),
  local(OFFSETS), local(pos), store(),
  local(FIRST),
  when(local(TABLE), lit(0), lit(65536 * 4), [0xfc, 0x0b, 0]),
  loop(
    local(pos), local(END), call(0), tee(next), zero, when(lit(-1), ret),
    local(next), lit(0), lt,
    when(
      local(next), lit(-1), xor, tee(quote), set(next),
      local(pos), local(next), eq, when(endOfText),
      local(count), set(bare),
    ),
    local(count), local(LIMIT), ge, when(lit(-1), ret),
    local(next), local(pos), sub, set(len),
    lit(0), set(id),
    local(FIRST), zero, local(predicted), local(OLD_COUNT), lt, and,
    when(
      readAt(OLD_OFFSETS, predicted), set(source),
      wordAt(OLD_OFFSETS, predicted), load(4), local(source), sub, local(len), eq,
      when(
        local(pos), local(source), local(len), call(1),
        when(readAt(OLD_IDS, predicted), set(id), local(predicted), lit(1), add, set(predicted)),
      ),
    ),
    local(id), zero,
    when(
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
    ),
    local(FIRST), zero, local(id), zero, zero, and,
    when(
      readAt(OLD_POS, id), tee(source), lit(0), gt,
      when(
        local(source), set(predicted),
        wordAt(NEW_POS, id),
        local(count), lit(1), add, lit(-1), readAt(NEW_POS, id), zero, 0x1b, store(),
      ),
    ),
    wordAt(IDS, count), local(id), store(),
    local(count), lit(1), add, set(count),
    wordAt(OFFSETS, count), local(next), store(),
    local(quote), when(endOfText),
    local(next), set(pos), branch(0),
  ),
  lit(-1),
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
export function createScanner(pages) {
  if (scanner === undefined) {
    const binary = concat([
      [0, 97, 115, 109, 1, 0, 0, 0],
      section(1, [3, signature(2), signature(3), signature(15)]),
      section(2, [1, str('env'), str('memory'), 2, 0, 1]),
      section(3, [4, 0, 1, 0, 2]),
      section(7, [1, str('scan'), 0, 3]),
      section(10, [
        4,
        functionBody([[2, i32], [1, 0x7b]], lineEnd),
        functionBody([], sameLine),
        functionBody([[2, i32]], fingerprint),
        functionBody([[12, i32]], scan),
      ]),
    ]);
    scanner = new WebAssembly.Module(Uint8Array.from(binary));
  }
  const memory = new WebAssembly.Memory({ initial: pages });
  const instance = new WebAssembly.Instance(scanner, { env: { memory } });
  return { memory, scan: instance.exports.scan };
}
