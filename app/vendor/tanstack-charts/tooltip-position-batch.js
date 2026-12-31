let pending;
function batchTooltipPositions(listeners) {
  if (!pending && listeners.length < 2) {
    listeners[0]?.();
    return;
  }
  const previous = pending;
  const measurements = [];
  pending = measurements;
  try {
    for (const listener of listeners) listener();
  } finally {
    try {
      while (measurements.length) {
        const writes = measurements.splice(0).map((measure) => measure());
        for (const write of writes) write?.();
      }
    } finally {
      pending = previous;
    }
  }
}
function positionTooltip(measure) {
  if (pending) pending.push(measure);
  else measure()?.();
}
const deferredPortalPosition = /* @__PURE__ */ Symbol();
export {
  batchTooltipPositions,
  deferredPortalPosition,
  positionTooltip
};
