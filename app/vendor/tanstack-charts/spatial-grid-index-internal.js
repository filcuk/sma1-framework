function createGridIndex(points, probe) {
  const count = points.length;
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  const outside = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let index = 0; index < count; index += 1) {
    const { x, y } = points[index];
    xs[index] = x;
    ys[index] = y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      outside.push(index);
      continue;
    }
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const inside = count - outside.length;
  const width = inside ? maxX - minX : 0;
  const height = inside ? maxY - minY : 0;
  const cellSize = width > 0 && height > 0 ? Math.sqrt(width * height / Math.max(1, inside)) : Math.max(width, height) / Math.max(1, inside);
  const columns = axisCells(width, cellSize, inside);
  const rows = axisCells(height, cellSize, inside);
  const cellWidth = columns > 1 ? width / columns : 0;
  const cellHeight = rows > 1 ? height / rows : 0;
  const scaleX = columns > 1 ? columns / width : 0;
  const scaleY = rows > 1 ? rows / height : 0;
  const slackX = cellWidth * 1e-6;
  const slackY = cellHeight * 1e-6;
  const cellCount = columns * rows;
  const cellOf = new Int32Array(count);
  const starts = new Int32Array(cellCount + 1);
  for (let index = 0; index < count; index += 1) {
    const x = xs[index];
    const y = ys[index];
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      cellOf[index] = -1;
      continue;
    }
    const cell = clampCell((y - minY) * scaleY, rows) * columns + clampCell((x - minX) * scaleX, columns);
    cellOf[index] = cell;
    starts[cell + 1] += 1;
  }
  for (let cell = 0; cell < cellCount; cell += 1) {
    starts[cell + 1] += starts[cell];
  }
  const fill = starts.slice(0, cellCount);
  const members = new Int32Array(inside);
  for (let index = 0; index < count; index += 1) {
    const cell = cellOf[index];
    if (cell >= 0) members[fill[cell]++] = index;
  }
  return {
    findNearest(x, y, maxDistance = Infinity) {
      const limit = Math.max(0, maxDistance) ** 2;
      let best = -1;
      let bestDistance = Infinity;
      const visit = (index) => {
        const dx = xs[index] - x;
        const dy = ys[index] - y;
        const distance = dx * dx + dy * dy;
        if (distance < bestDistance || distance === bestDistance && (best < 0 || index < best)) {
          best = index;
          bestDistance = distance;
        }
      };
      const visitCell = (column, row) => {
        if (probe) probe.cells += 1;
        const cell = row * columns + column;
        const end = starts[cell + 1];
        for (let slot = starts[cell]; slot < end; slot += 1) {
          const index = members[slot];
          const dx = xs[index] - x;
          const dy = ys[index] - y;
          const distance = dx * dx + dy * dy;
          if (distance < bestDistance || distance === bestDistance && (best < 0 || index < best)) {
            best = index;
            bestDistance = distance;
          }
        }
      };
      const rectDistance = (left, top, right, bottom) => {
        const dx = x < left ? left - x : x > right ? x - right : 0;
        const dy = y < top ? top - y : y > bottom ? y - bottom : 0;
        return dx * dx + dy * dy;
      };
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        for (let index = 0; index < count; index += 1) visit(index);
      } else if (inside) {
        const column = clampCell((x - minX) * scaleX, columns);
        const row = clampCell((y - minY) * scaleY, rows);
        for (let ring = 0; ; ring += 1) {
          const left = column - ring;
          const right = column + ring;
          const top = row - ring;
          const bottom = row + ring;
          const firstColumn = Math.max(0, left);
          const lastColumn = Math.min(columns - 1, right);
          if (top >= 0) {
            for (let cell = firstColumn; cell <= lastColumn; cell += 1) {
              visitCell(cell, top);
            }
          }
          if (ring > 0 && bottom < rows) {
            for (let cell = firstColumn; cell <= lastColumn; cell += 1) {
              visitCell(cell, bottom);
            }
          }
          const firstRow = Math.max(0, top + 1);
          const lastRow = Math.min(rows - 1, bottom - 1);
          if (left >= 0) {
            for (let cell = firstRow; cell <= lastRow; cell += 1) {
              visitCell(left, cell);
            }
          }
          if (ring > 0 && right < columns) {
            for (let cell = firstRow; cell <= lastRow; cell += 1) {
              visitCell(right, cell);
            }
          }
          let bound = Infinity;
          if (left > 0) {
            const edge = minX + left * cellWidth + slackX;
            bound = Math.min(bound, rectDistance(minX, minY, edge, maxY));
          }
          if (right < columns - 1) {
            const edge = minX + (right + 1) * cellWidth - slackX;
            bound = Math.min(bound, rectDistance(edge, minY, maxX, maxY));
          }
          if (top > 0) {
            const edge = minY + top * cellHeight + slackY;
            bound = Math.min(bound, rectDistance(minX, minY, maxX, edge));
          }
          if (bottom < rows - 1) {
            const edge = minY + (bottom + 1) * cellHeight - slackY;
            bound = Math.min(bound, rectDistance(minX, edge, maxX, maxY));
          }
          const covered = left <= 0 && right >= columns - 1 && top <= 0 && bottom >= rows - 1;
          if (covered || bound > bestDistance || bound > limit) break;
        }
      }
      for (const index of outside) visit(index);
      return best >= 0 && bestDistance <= limit ? points[best] : null;
    }
  };
}
function axisCells(extent, cellSize, count) {
  if (!Number.isFinite(extent) || !Number.isFinite(cellSize)) return 1;
  if (!(extent > 0) || !(cellSize > 0)) return 1;
  const cells = Math.max(1, Math.min(count, Math.ceil(extent / cellSize)));
  return Number.isFinite(cells / extent) ? cells : 1;
}
function clampCell(position, cells) {
  if (cells === 1) return 0;
  const cell = Math.floor(position);
  return cell < 0 ? 0 : cell >= cells ? cells - 1 : cell;
}
export {
  createGridIndex
};
