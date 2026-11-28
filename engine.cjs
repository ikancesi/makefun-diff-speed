const header = (n, m, hunks, deleted, inserted) =>
  `makefun-diff/1 old=${n} new=${m} hunks=${hunks} deleted=${deleted} inserted=${inserted}\n`;

function splitLines(text) {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

function intern(oldLines, newLines, oldBare, newBare) {
  const a = new Int32Array(oldLines.length);
  const b = new Int32Array(newLines.length);
  const oldPosition = new Int32Array(a.length + 1);
  const newPosition = new Int32Array(a.length + 1);
  const ids = new Map();
  let count = 0;
  for (let x = 0; x < a.length; x++) {
    const key = oldLines[x];
    if (x === oldBare) {
      a[x] = ++count;
      oldPosition[count] = x + 1;
      continue;
    }
    const previous = ids.get(key);
    if (previous === undefined) {
      ids.set(key, ++count);
      a[x] = count;
      oldPosition[count] = x + 1;
    } else {
      a[x] = previous;
      oldPosition[previous] = -1;
    }
  }
  for (let y = 0; y < b.length; y++) {
    const line = newLines[y];
    const id = y === newBare
      ? (oldBare >= 0 && oldLines[oldBare] === line ? a[oldBare] : 0)
      : (ids.get(line) ?? 0);
    b[y] = id;
    if (id !== 0 && oldPosition[id] > 0) newPosition[id] = newPosition[id] === 0 ? y + 1 : -1;
  }
  return { a, b, oldPosition, newPosition };
}

function anchorChain(a, oldPosition, newPosition, x0, x1, y0, y1) {
  const tails = new Int32Array(x1 - x0);
  const tailX = new Int32Array(tails.length);
  const previous = new Int32Array(tails.length);
  let size = 0;
  for (let x = x0; x < x1; x++) {
    const id = a[x];
    const y = newPosition[id] - 1;
    if (oldPosition[id] <= 0 || y < y0 || y >= y1) continue;
    let end = size;
    if (end > 0 && tails[end - 1] > y) {
      let start = 0;
      while (start < end) {
        const mid = (start + end) >>> 1;
        if (tails[mid] < y) start = mid + 1;
        else end = mid;
      }
    }
    previous[x - x0] = end === 0 ? -1 : tailX[end - 1];
    tails[end] = y;
    tailX[end] = x;
    if (end === size) size++;
  }
  const xs = new Int32Array(size);
  const ys = new Int32Array(size);
  let x = tailX[size - 1];
  for (let i = size - 1; i >= 0; i--) {
    xs[i] = x;
    ys[i] = newPosition[a[x]] - 1;
    x = previous[x - x0];
  }
  return { xs, ys };
}

// Keeping the entire chain gives a valid edit script. Dropping consecutive
// anchors costs two edits per anchor because each occurs exactly once per side.
// A shortest path that drops such an interval can be improved if that lower
// bound exceeds the cost of the chain between its two surrounding anchors.
function certifiedAnchors(a, b, xs, ys, x0, x1, y0, y1) {
  const count = xs.length;
  const potential = new Int32Array(count + 2);
  for (let i = 0; i <= count; i++) {
    const x = i === count ? x1 : xs[i];
    const y = i === count ? y1 : ys[i];
    while (x0 < x && y0 < y && a[x0] === b[y0]) { x0++; y0++; }
    let xe = x, ye = y;
    while (xe > x0 && ye > y0 && a[xe - 1] === b[ye - 1]) { xe--; ye--; }
    potential[i + 1] = potential[i] + xe - x0 + ye - y0 - 2;
    x0 = x + 1;
    y0 = y + 1;
  }
  const right = new Int32Array(count + 2);
  right[count + 1] = potential[count + 1];
  for (let i = count; i >= 2; i--) right[i] = Math.max(potential[i], right[i + 1]);
  const forced = new Uint8Array(count);
  let left = 0;
  for (let i = 0; i < count; i++) {
    left = Math.min(left, potential[i]);
    forced[i] = right[i + 2] + 2 < left;
  }
  return forced;
}

function addChange(out, x, y, del, ins) {
  if (del === 0 && ins === 0) return;
  const last = out.at(-1);
  if (last !== undefined && last.x + last.del === x && last.y + last.ins === y) {
    last.del += del;
    last.ins += ins;
  } else {
    out.push({ x, y, del, ins });
  }
}

function search(a, b, x0, x1, y0, y1, changes, scratch) {
  while (x0 < x1 && y0 < y1 && a[x0] === b[y0]) { x0++; y0++; }
  const n = x1 - x0, m = y1 - y0;
  if (n === 0 || m === 0) {
    addChange(changes, x0, y0, n, m);
    return;
  }
  if (n === 1) {
    let y = y0 + 1;
    while (y < y1 && a[x0] !== b[y]) y++;
    if (y === y1) addChange(changes, x0, y0, 1, m);
    else {
      addChange(changes, x0, y0, 0, y - y0);
      addChange(changes, x1, y + 1, 0, y1 - y - 1);
    }
    return;
  }
  if (m === 1) {
    let x = x0 + 1;
    while (x < x1 && a[x] !== b[y0]) x++;
    if (x === x1) addChange(changes, x0, y0, n, 1);
    else {
      addChange(changes, x0, y0, x - x0, 0);
      addChange(changes, x + 1, y1, x1 - x - 1, 0);
    }
    return;
  }
  if (n + m > 128) {
    let y = y0;
    while (y < y1 && b[y] === 0) y++;
    if (y === y1) {
      addChange(changes, x0, y0, n, m);
      return;
    }
  }

  // One frontier row per edit depth. An entry is the number of old lines
  // consumed after the diagonal's greedy snake, or -1 for an unreachable path.
  let trace = scratch.trace;
  let rowStart = 1, previousStart = 0;
  for (let depth = 1; depth <= n + m; depth++) {
    const nextStart = rowStart + depth + 1;
    if (nextStart > trace.length) {
      const larger = new Int32Array(Math.max(trace.length * 2, nextStart));
      larger.set(trace);
      scratch.trace = trace = larger;
    }
    for (let i = 0; i <= depth; i++) {
      const k = 2 * i - depth;
      const remove = i > 0 ? trace[previousStart + i - 1] : -1;
      const add = i < depth ? trace[previousStart + i] : -1;
      const deletion = remove >= 0 && remove < n ? remove + 1 : -1;
      const insertion = add >= 0 && add - k <= m ? add : -1;
      let x = Math.max(deletion, insertion);
      if (x < 0) {
        trace[rowStart + i] = -1;
        continue;
      }
      let y = x - k;
      while (x < n && y < m && a[x0 + x] === b[y0 + y]) { x++; y++; }
      trace[rowStart + i] = x;
      if (x === n && y === m) {
        const edits = [];
        let column = i, prevStart = rowStart;
        for (let d = depth; d > 0; d--) {
          prevStart -= d;
          const diagonal = 2 * column - d;
          const remove = column > 0 ? trace[prevStart + column - 1] : -1;
          const add = column < d ? trace[prevStart + column] : -1;
          const byDeletion = remove >= 0 && remove < n ? remove + 1 : -1;
          const byInsertion = add >= 0 && add - diagonal <= m ? add : -1;
          if (byDeletion >= byInsertion) {
            edits.push([x0 + remove, y0 + remove - diagonal + 1, 1, 0]);
            column--;
          } else {
            edits.push([x0 + add, y0 + add - diagonal - 1, 0, 1]);
          }
        }
        for (let j = edits.length - 1; j >= 0; j--) addChange(changes, ...edits[j]);
        return;
      }
    }
    previousStart = rowStart;
    rowStart = nextStart;
  }
}

function editChanges(a, b, oldPosition, newPosition) {
  let prefix = 0;
  let x1 = a.length, y1 = b.length;
  while (prefix < x1 && prefix < y1 && a[prefix] === b[prefix]) prefix++;
  while (x1 > prefix && y1 > prefix && a[x1 - 1] === b[y1 - 1]) { x1--; y1--; }
  let x = prefix, y = prefix;
  const changes = [];
  const scratch = { trace: new Int32Array(256) };
  if (x1 - x > 32 && y1 - y > 32) {
    const { xs, ys } = anchorChain(a, oldPosition, newPosition, x, x1, y, y1);
    const forced = certifiedAnchors(a, b, xs, ys, x, x1, y, y1);
    for (let i = 0; i < xs.length; i++) {
      if (forced[i] === 0) continue;
      if (x !== xs[i] || y !== ys[i]) search(a, b, x, xs[i], y, ys[i], changes, scratch);
      x = xs[i] + 1;
      y = ys[i] + 1;
    }
  }
  search(a, b, x, x1, y, y1, changes, scratch);
  return changes;
}

function changesFromGaps(a, b, gaps, count) {
  const changes = [];
  const scratch = { trace: new Int32Array(256) };
  for (let i = 0; i < count * 4; i += 4) {
    search(a, b, gaps[i], gaps[i + 1], gaps[i + 2], gaps[i + 3], changes, scratch);
  }
  return changes;
}

function patchPlan(n, m, changes) {
  let deleted = 0, inserted = 0;
  const groups = [];
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i];
    const previous = changes[i - 1];
    deleted += c.del;
    inserted += c.ins;
    if (previous === undefined || c.x - previous.x - previous.del > 6) groups.push(i);
  }
  const firstLine = header(n, m, groups.length, deleted, inserted);
  groups.push(changes.length);
  return { firstLine, groups };
}

function render(a, b, oldBare, newBare, changes) {
  const { firstLine, groups } = patchPlan(a.length, b.length, changes);
  const patch = [firstLine];
  const oldLine = (op, at) => patch.push(op, a[at], at === oldBare ? '\n%\n' : '\n');
  for (let h = 0; h + 1 < groups.length; h++) {
    const first = changes[groups[h]], last = changes[groups[h + 1] - 1];
    const before = Math.min(3, first.x);
    const after = Math.min(3, a.length - last.x - last.del);
    const x0 = first.x - before, y0 = first.y - before;
    const x1 = last.x + last.del + after, y1 = last.y + last.ins + after;
    patch.push(`@ ${x0 + 1} ${x1 - x0} ${y0 + 1} ${y1 - y0}\n`);
    let x = x0;
    for (let i = groups[h]; i < groups[h + 1]; i++) {
      const c = changes[i];
      for (; x < c.x; x++) oldLine('=', x);
      for (; x < c.x + c.del; x++) oldLine('-', x);
      for (let y = c.y; y < c.y + c.ins; y++) patch.push('+', b[y], y === newBare ? '\n%\n' : '\n');
    }
    for (; x < x1; x++) oldLine('=', x);
  }
  return patch.join('');
}

function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldLines = splitLines(input.old);
  if (input.old === input.new) return header(oldLines.length, oldLines.length, 0, 0, 0);
  const newLines = splitLines(input.new);
  const oldBare = input.old.endsWith('\n') ? -1 : oldLines.length - 1;
  const newBare = input.new.endsWith('\n') ? -1 : newLines.length - 1;
  const { a, b, oldPosition, newPosition } = intern(oldLines, newLines, oldBare, newBare);
  return render(oldLines, newLines, oldBare, newBare, editChanges(a, b, oldPosition, newPosition));
}

module.exports = { changesFromGaps, patchPlan, run };
