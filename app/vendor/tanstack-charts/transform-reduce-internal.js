import {
  isFiniteNumber,
  materializeGroups,
  orderedIndexes,
  transformValues
} from "./transform-internal.js";
function prepareOutputs(data, outputs) {
  return Object.entries(outputs).map(([name, { reduce, value }]) => [
    name,
    reduce,
    value === void 0 ? [] : transformValues(data, value)
  ]);
}
function assertTransformOutputNames(outputs, reserved, transform) {
  const collision = Object.keys(outputs).find((name) => reserved.includes(name));
  if (collision) {
    throw new TypeError(
      `${transform}: output name "${collision}" is reserved by the transform`
    );
  }
}
function reducePreparedOutputs(data, indexes, group, outputs, states) {
  return Object.fromEntries(
    outputs.map(([name, reduce, column], slot) => {
      if (typeof reduce === "function") {
        return [
          name,
          reduce({
            values: indexes.map((i) => column[i]).filter(isFiniteNumber),
            data: indexes.filter((i) => i in data).map((i) => data[i]),
            indexes,
            group
          })
        ];
      }
      const extremum = reduce === "min" || reduce === "max";
      let [result, count] = states?.[slot] ?? [extremum ? NaN : 0, 0];
      for (const index of indexes) {
        const value = reduce === "count" ? Number(index in data) : column[index];
        if (!isFiniteNumber(value)) continue;
        if (extremum) result = count ? Math[reduce](result, value) : value;
        else result += value;
        count++;
      }
      if (states) states[slot] = [result, count];
      return [name, reduce === "mean" ? result / count : result];
    })
  );
}
function orderedTransform(data, options, transform, collect) {
  assertTransformOutputNames(
    options.outputs,
    ["source", "sourceIndexes"],
    transform
  );
  const outputs = prepareOutputs(data, options.outputs);
  const hasCustom = outputs.some(([, reduce]) => typeof reduce === "function");
  return materializeGroups(data, options.by).flatMap(({ group, indexes }) => {
    return collect(
      orderedIndexes(data, indexes, options.orderBy, options.order),
      (indices, states) => reducePreparedOutputs(data, indices, group, outputs, states),
      hasCustom
    );
  });
}
export {
  assertTransformOutputNames,
  orderedTransform,
  prepareOutputs,
  reducePreparedOutputs
};
