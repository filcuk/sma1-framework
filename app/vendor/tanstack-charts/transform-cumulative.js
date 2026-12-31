import { toArray } from "./transform-internal.js";
import {
  orderedTransform
} from "./transform-reduce-internal.js";
function cumulative(source, options) {
  const data = toArray(source);
  return orderedTransform(
    data,
    options,
    "cumulative",
    (ordered, reduce, hasCustom) => {
      const states = [];
      let prefix;
      return ordered.map((index, position) => {
        if (hasCustom) {
          const sourceIndexes = ordered.slice(0, position + 1);
          return {
            ...data[index],
            source: sourceIndexes.map((i) => data[i]),
            sourceIndexes,
            ...reduce(sourceIndexes)
          };
        }
        prefix = [data[index], index, prefix];
        return cumulativeRow(prefix, reduce, states);
      });
    }
  );
}
function cumulativeRow(prefix, reduce, states) {
  function history(key) {
    const values = [];
    for (let node = prefix; node; node = node[2])
      values.push(node[key]);
    return values.reverse();
  }
  let source;
  let indexes;
  return {
    ...prefix[0],
    get source() {
      return source ??= history(0);
    },
    get sourceIndexes() {
      return indexes ??= history(1);
    },
    ...reduce([prefix[1]], states)
  };
}
export {
  cumulative
};
