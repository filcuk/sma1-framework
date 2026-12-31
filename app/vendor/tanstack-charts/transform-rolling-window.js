import { isFiniteNumber, toArray } from "./transform-internal.js";
import { orderedTransform } from "./transform-reduce-internal.js";
function rollingWindow(source, options) {
  const data = toArray(source);
  const { size, anchor, partial } = options;
  if (!isFiniteNumber(size) || size <= 0) {
    throw new TypeError("rollingWindow: size must be a positive finite number");
  }
  const width = Math.floor(size);
  const endOffset = anchor === "start" ? width : anchor === "middle" ? Math.floor(width / 2) + 1 : 1;
  const startOffset = endOffset - width;
  return orderedTransform(
    data,
    options,
    "rollingWindow",
    (ordered, reduce) => ordered.flatMap((index, position) => {
      const start = position + startOffset;
      const end = position + endOffset;
      if (partial === false && (start < 0 || end > ordered.length)) return [];
      const sourceIndexes = ordered.slice(Math.max(0, start), end);
      return {
        ...data[index],
        source: sourceIndexes.map((i) => data[i]),
        sourceIndexes,
        ...reduce(sourceIndexes)
      };
    })
  );
}
export {
  rollingWindow
};
