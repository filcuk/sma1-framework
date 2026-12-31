import { createChartRuntime } from "./runtime.js";
import { resolveChartHostTabIndex } from "./adapter-shared.js";
import { createDomTextMeasurer } from "./dom-text.js";
import { findNearestPoint, viewportInteractionPoints } from "./scene.js";
import { focusDisabled } from "./focus-disabled.js";
import { nearestPoint } from "./nearest.js";
import {
  chartPointFromNavigationOrder,
  chartPointFromSceneOrder,
  resolveChartFocusStrategy,
  resolveChartPointerFocus,
  restoreChartFocusPoint,
  sameChartPointIdentity
} from "./interaction.js";
import {
  createChartCursorHostSession
} from "./cursor-host-contract.js";
function resolveChartRenderer(scene, defaultRenderer) {
  const renderer = findLayerRenderer(scene.nodes, defaultRenderer) ?? findGuideLayerRenderer(scene.focusGuides, defaultRenderer);
  return renderer?.compose(defaultRenderer) ?? defaultRenderer;
}
function findGuideLayerRenderer(guides, defaultRenderer) {
  for (const guide of guides ?? []) {
    if (guide.renderer !== void 0 && guide.renderer !== defaultRenderer) {
      return requiredCompositor(guide.renderer);
    }
  }
  return void 0;
}
function findLayerRenderer(nodes, defaultRenderer) {
  for (const node of nodes) {
    if (node.renderer !== void 0 && node.renderer !== defaultRenderer) {
      return requiredCompositor(node.renderer);
    }
    if (node.kind === "group") {
      const renderer = findLayerRenderer(node.children, defaultRenderer);
      if (renderer) return renderer;
    }
  }
  return void 0;
}
function requiredCompositor(renderer) {
  const candidate = renderer;
  if (typeof candidate.compose !== "function") {
    throw new TypeError(
      `Mark renderer "${renderer.id}" cannot compose chart layers`
    );
  }
  return renderer;
}
function mountChartRenderer(container, initialOptions, runtime = createChartRuntime()) {
  resolveTooltipInput(initialOptions.definition.tooltip);
  let options = initialOptions;
  let scene;
  let interactionScene;
  let focusedPoint = null;
  let notifiedPoints = [];
  let focusSource = "pointer";
  let emphasisFocus;
  let focusOwner = null;
  let pointerPosition = null;
  let pointerClientX;
  let pointerClientY;
  let pinnedKey = null;
  let observer;
  let observedContentSize;
  let measuredBounds;
  let renderedWidth;
  let renderedHeight;
  let renderFrame;
  let forceScheduledRender = false;
  let scheduledRenderReason;
  let destroyed = false;
  let hasRendered = false;
  let surface;
  let unsubscribePresentation;
  let renderingSurface = false;
  let paintingFocus = false;
  let tooltipExtension;
  let tooltipInstance;
  let suppressNextSurfaceFocus = false;
  let spatialIndex;
  const controlInstances = /* @__PURE__ */ new Map();
  let cursorSession;
  let cursorMode;
  let cursorMatch;
  let cursorExtension;
  let renderedCursorBinding;
  let unsubscribeCursor;
  let cursorPresentation = null;
  let hasCursorPresentation = false;
  const previousPosition = container.style.position;
  const view = container.ownerDocument.defaultView;
  const computedPosition = view?.getComputedStyle(container).position;
  const ownsPosition = !computedPosition || computedPosition === "static";
  const domText = createDomTextMeasurer(container);
  const fontSet = container.ownerDocument.fonts;
  if (ownsPosition) container.style.position = "relative";
  const render = (refreshText = false, reason = "update") => {
    if (destroyed) return;
    if (refreshText && !options.measureText) domText.refresh();
    const previousFocusedPoint = focusedPoint;
    const previousCursorPresentation = cursorPresentation;
    const previousCursorBinding = renderedCursorBinding;
    scene = createHostedScene(createScene());
    renderedWidth = scene.width;
    renderedHeight = scene.height;
    interactionScene = scene;
    const renderer = resolveChartRenderer(scene, options.renderer);
    if (!surface) {
      surface = renderer.mount(container, scheduleRender);
      subscribeToPresentation();
    } else if (surface.renderer !== renderer) {
      unsubscribePresentation?.();
      unsubscribePresentation = void 0;
      destroyTooltip();
      destroyHostControls();
      surface.destroy();
      container.replaceChildren();
      surface = renderer.mount(container, scheduleRender);
      subscribeToPresentation();
      hasRendered = false;
    }
    renderingSurface = true;
    try {
      surface.render(scene, {
        ariaLabel: options.ariaLabel,
        ariaDescription: options.ariaDescription,
        className: options.className,
        tabIndex: resolveChartHostTabIndex(
          options.definition,
          options.tabIndex
        ),
        idPrefix: options.idPrefix,
        animation: hasRendered ? resolveAnimation(options.definition.svgAnimation, container, reason) : void 0
      });
    } finally {
      renderingSurface = false;
    }
    syncHostControls();
    hasRendered = true;
    const presentedPoints = interactionPoints();
    spatialIndex = options.definition.focus === false ? void 0 : options.definition.spatialIndex?.(
      viewportInteractionPoints(scene, scene.points),
      { scene }
    );
    const nextCursorBinding = cursorBinding();
    renderedCursorBinding = nextCursorBinding;
    if (nextCursorBinding) {
      applyCursorState(true);
    } else if (previousCursorBinding) {
      cursorPresentation = null;
      focusedPoint = null;
      pinnedKey = null;
      pointerPosition = null;
      focusOwner = null;
      paintFocus(null, []);
      if (previousFocusedPoint) {
        notifyFocus(null, []);
      }
    } else {
      cursorPresentation = null;
      const ownsPointer = focusOwner === "pointer";
      const trackingPointer = pinnedKey === null && (ownsPointer || pointerPosition && focusOwner === "controlled" && focusSource === "pointer");
      if (trackingPointer && ownsPointer && reason !== "update") {
        refreshPointerPosition();
      }
      const nextFocusedPoints = trackingPointer ? resolvePointerFocus(pointerPosition) : previousFocusedPoint ? (() => {
        const restored = restoreChartFocusPoint(
          presentedPoints,
          previousFocusedPoint
        );
        return restored ? focusPointsForPoint(restored, presentedPoints) : [];
      })() : [];
      const nextFocusedPoint = nextFocusedPoints[0] ?? null;
      focusedPoint = nextFocusedPoint;
      if (!nextFocusedPoint) pinnedKey = null;
      if (previousFocusedPoint || nextFocusedPoint || previousCursorPresentation) {
        if (!trackingPointer) focusSource = "restored";
        paintFocus(nextFocusedPoint, nextFocusedPoints);
        notifyFocus(nextFocusedPoint, nextFocusedPoints);
      }
    }
    const onRender = options.onRender;
    if (onRender) {
      onRender({ container, scene, surface, interaction });
    }
  };
  const observesContainerWidth = () => options.width === void 0;
  const observesContainerHeight = () => options.height === void 0 && !isPositiveFiniteNumber(options.aspectRatio);
  const currentContainerContentSize = (bounds) => {
    const styles = view?.getComputedStyle(container);
    const paddingWidth = cssPixelLength(styles?.paddingLeft) + cssPixelLength(styles?.paddingRight);
    const paddingHeight = cssPixelLength(styles?.paddingTop) + cssPixelLength(styles?.paddingBottom);
    const borderWidth = cssPixelLength(styles?.borderLeftWidth) + cssPixelLength(styles?.borderRightWidth);
    const borderHeight = cssPixelLength(styles?.borderTopWidth) + cssPixelLength(styles?.borderBottomWidth);
    return {
      width: contentBoxDimension(
        styles?.width,
        styles?.boxSizing,
        bounds?.width,
        paddingWidth,
        borderWidth
      ),
      height: contentBoxDimension(
        styles?.height,
        styles?.boxSizing,
        bounds?.height,
        paddingHeight,
        borderHeight
      )
    };
  };
  const currentSize = () => {
    const measureWidth = observesContainerWidth();
    const measureHeight = observesContainerHeight();
    const bounds = (measureWidth || measureHeight) && !observedContentSize ? container.getBoundingClientRect() : void 0;
    if (bounds) measuredBounds = bounds;
    const contentSize = measureWidth || measureHeight ? observedContentSize ?? currentContainerContentSize(bounds) : void 0;
    const width = options.width ?? contentSize?.width;
    return {
      width,
      height: measureHeight ? contentSize?.height : void 0
    };
  };
  const responsiveSizeChanged = () => {
    const next = currentSize();
    return observesContainerWidth() && next.width !== void 0 && next.width !== renderedWidth || observesContainerHeight() && next.height !== void 0 && next.height !== renderedHeight;
  };
  const configureObserver = () => {
    observer?.disconnect();
    observer = void 0;
    if (observedContentSize) measuredBounds = container.getBoundingClientRect();
    observedContentSize = void 0;
    if (!observesContainerWidth() && !observesContainerHeight()) return;
    const ResizeObserverConstructor = view?.ResizeObserver;
    if (!ResizeObserverConstructor) return;
    observer = new ResizeObserverConstructor((entries) => {
      const entry = entries.find((candidate) => candidate.target === container) ?? entries[0];
      if (entry && !observedContentSize && measuredBounds) {
        const bounds = container.getBoundingClientRect();
        const content = currentContainerContentSize(bounds);
        if (bounds.width === measuredBounds.width && content.width === scene.width) {
          renderedWidth = positiveFiniteNumber(entry.contentRect.width) ?? renderedWidth;
        }
        if (bounds.height === measuredBounds.height && content.height === scene.height) {
          renderedHeight = positiveFiniteNumber(entry.contentRect.height) ?? renderedHeight;
        }
      }
      observedContentSize = entry ? {
        width: positiveFiniteNumber(entry.contentRect.width),
        height: positiveFiniteNumber(entry.contentRect.height)
      } : void 0;
      if (!responsiveSizeChanged()) return;
      scheduleRender(false, "resize");
    });
    observer.observe(container);
  };
  const scheduleRender = (force = false, reason = "layout") => {
    forceScheduledRender ||= force;
    scheduledRenderReason = scheduledRenderReason === "layout" || reason === "layout" ? "layout" : "resize";
    if (renderFrame !== void 0) return;
    if (!view?.requestAnimationFrame) {
      const shouldRender = forceScheduledRender || responsiveSizeChanged();
      forceScheduledRender = false;
      const nextReason = scheduledRenderReason ?? "layout";
      scheduledRenderReason = void 0;
      if (shouldRender) render(true, nextReason);
      return;
    }
    renderFrame = view.requestAnimationFrame(() => {
      renderFrame = void 0;
      const shouldRender = forceScheduledRender || responsiveSizeChanged();
      forceScheduledRender = false;
      const nextReason = scheduledRenderReason ?? "layout";
      scheduledRenderReason = void 0;
      if (shouldRender) render(true, nextReason);
    });
  };
  const handleFontLoad = () => {
    if (destroyed || options.measureText) return;
    domText.invalidate();
    scheduleRender(true);
  };
  const cursorBinding = () => options.definition.cursor;
  const cursorIsPinned = () => cursorSession?.getState()?.pinned === true;
  const interactionIsPinned = () => pinnedKey !== null || cursorIsPinned();
  const configureCursorController = () => {
    const nextBinding = cursorBinding();
    if (nextBinding) hasCursorPresentation = true;
    const nextController = nextBinding?.controller;
    const nextMode = nextBinding?.mode;
    const nextMatch = nextBinding?.mode === "focus" ? nextBinding.match ?? "xy" : void 0;
    if (nextController === cursorSession?.controller && nextMode === cursorMode && nextMatch === cursorMatch && nextBinding?.use === cursorExtension) {
      return;
    }
    unsubscribeCursor?.();
    unsubscribeCursor = void 0;
    cursorSession?.destroy();
    cursorSession = nextBinding ? createChartCursorHostSession(nextBinding) : void 0;
    cursorMode = nextMode;
    cursorMatch = nextMatch;
    cursorExtension = nextBinding?.use;
    unsubscribeCursor = cursorSession?.subscribe(() => {
      if (!destroyed && hasRendered) applyCursorState(false);
    });
  };
  const applyCursorState = (notifyRestored) => {
    const binding = cursorBinding();
    if (!binding) {
      cursorPresentation = null;
      return;
    }
    const session = cursorSession;
    if (!session) return;
    const state = session.getState();
    if (state?.source !== "pointer" || !session.owns(state)) {
      pointerPosition = null;
    }
    cursorPresentation = session.resolvePresentation(scene, binding, state);
    const previous = focusedPoint;
    if (binding.mode === "focus") {
      const focus = resolveChartFocusStrategy(options.definition.focus);
      const points = session.resolveFocus(
        interactionPoints(),
        binding,
        state,
        focus
      );
      const point = points[0] ?? null;
      if (state) focusSource = state.source;
      pinnedKey = state?.pinned && point ? point.key : null;
      focusedPoint = point;
      paintFocus(point, points);
      if (!sameChartPointIdentity(previous, point) || notifyRestored && (previous !== null || point !== null)) {
        notifyFocus(point, points);
      }
      return;
    }
    pinnedKey = null;
    focusedPoint = null;
    paintFocus(null, []);
    if (previous) {
      notifyFocus(null, []);
    }
  };
  const publishFocusCursor = (points, pinned = interactionIsPinned()) => {
    const binding = cursorBinding();
    if (binding?.mode !== "focus") return false;
    const session = cursorSession;
    if (!session) return false;
    const point = points[0];
    if (!point) {
      session.clearOwnedTransient();
      return true;
    }
    session.publish(
      session.createFocusState(scene, binding, {
        primary: point,
        group: points,
        source: focusSource,
        pinned
      })
    );
    return true;
  };
  const updateFocus = (points, forcePaint = false) => {
    const point = points[0] ?? null;
    if (publishFocusCursor(points)) return;
    if (sameChartPointIdentity(point, focusedPoint)) {
      focusedPoint = point;
      if (forcePaint) paintFocus(point, points);
      return;
    }
    focusedPoint = point;
    paintFocus(point, points);
    notifyFocus(point, points);
  };
  const notifyFocus = (point, points) => {
    const previous = notifiedPoints;
    let groupChanged = previous.length !== points.length;
    if (options.onFocusGroupChange && !groupChanged) {
      for (let index = 0; index < points.length; index++) {
        if (!sameFocusObservation(previous[index], points[index])) {
          groupChanged = true;
          break;
        }
      }
    }
    notifiedPoints = points;
    if (!sameFocusObservation(previous[0] ?? null, point)) {
      options.onFocusChange?.(point);
    }
    if (groupChanged) options.onFocusGroupChange?.(points);
  };
  const dismissTooltip = () => {
    const binding = cursorBinding();
    if (!focusedPoint && !pinnedKey && !cursorSession?.getState()) return;
    const restoreFocus = Boolean(
      tooltipInstance?.contains(container.ownerDocument.activeElement)
    );
    pinnedKey = null;
    pointerPosition = null;
    focusOwner = null;
    if (binding) cursorSession?.clear();
    else updateFocus([]);
    const element = surface?.element;
    if (restoreFocus && element && "focus" in element && typeof element.focus === "function") {
      suppressNextSurfaceFocus = true;
      element.focus();
    }
  };
  const paintFocus = (point, points, updateTooltip = true) => {
    paintingFocus = true;
    let paintedScene;
    try {
      const focus = point ? {
        primary: point,
        group: points,
        source: focusSource,
        pinned: interactionIsPinned()
      } : null;
      paintedScene = emphasisFocus ? surface?.paintFocus(focus, pointerPosition, cursorPresentation, {
        stateFocus: emphasisFocus
      }) : hasCursorPresentation ? surface?.paintFocus(focus, pointerPosition, cursorPresentation) : surface?.paintFocus(focus, pointerPosition);
    } finally {
      paintingFocus = false;
    }
    interactionScene = paintedScene ?? scene;
    if (updateTooltip) paintTooltip(point, points);
  };
  const interaction = {
    clientToScene(clientX, clientY) {
      if (destroyed) return null;
      return surface?.clientToScene?.(scene, clientX, clientY) ?? null;
    },
    resolvePointer(clientX, clientY) {
      const position = interaction.clientToScene(clientX, clientY);
      const points = resolvePointerFocus(position);
      const point = points[0];
      return position && point ? { position, point, points } : null;
    },
    setControlledFocus(target, controlledOptions = {}) {
      if (destroyed) return;
      focusOwner = "controlled";
      if (!target) {
        focusSource = controlledOptions.source ?? "programmatic";
        pointerPosition = null;
        pinnedKey = null;
        updateFocus([]);
        focusOwner = null;
        return;
      }
      let resolution;
      let targetPoint;
      if (isPointerResolution(target)) {
        resolution = target;
        targetPoint = target.point;
      } else {
        resolution = null;
        targetPoint = target;
      }
      focusSource = controlledOptions.source ?? (resolution === null ? "programmatic" : "pointer");
      const points = interactionPoints();
      const point = restoreChartFocusPoint(points, targetPoint);
      pointerPosition = resolution?.position ?? null;
      if (!point) {
        pinnedKey = null;
        updateFocus([]);
        focusOwner = null;
        return;
      }
      const focusPoints = focusPointsForPoint(point, points);
      pinnedKey = controlledOptions.pinned && (tooltipIsSticky() || cursorBinding()?.pin === true) ? point.key : null;
      if (sameChartPointIdentity(point, focusedPoint)) {
        focusedPoint = point;
        paintFocus(point, focusPoints);
        return;
      }
      updateFocus(focusPoints);
    }
  };
  const trackPointer = (event) => {
    focusOwner = "pointer";
    pointerClientX = event.clientX;
    pointerClientY = event.clientY;
  };
  const refreshPointerPosition = () => {
    pointerPosition = interaction.clientToScene(pointerClientX, pointerClientY);
    return pointerPosition;
  };
  const updateFreeCursorAtPointer = () => {
    const binding = cursorBinding();
    if (binding?.mode !== "free") return false;
    if (cursorIsPinned()) return true;
    const position = refreshPointerPosition();
    if (!position || !plotContains(scene, position)) {
      pointerPosition = null;
      cursorSession?.clearOwnedTransient();
      return true;
    }
    const session = cursorSession;
    if (!session) return false;
    session.publish(
      session.createFreeState(scene, binding, position, "pointer", false)
    );
    return true;
  };
  const handlePointerMove = (event) => {
    if (controlContains(event.target)) {
      if (!interactionIsPinned()) {
        pointerPosition = null;
        focusOwner = null;
        updateFocus([]);
      }
      return;
    }
    if (options.definition.pointer === false || interactionIsPinned()) return;
    trackPointer(event);
    focusSource = "pointer";
    if (updateFreeCursorAtPointer()) return;
    updateFocus(
      resolvePointerFocus(refreshPointerPosition()),
      tooltipTracksPointer()
    );
  };
  const handlePointerDown = (event) => {
    if (options.definition.pointer === false || interactionIsPinned()) return;
    trackPointer(event);
    focusSource = "pointer";
    updateFreeCursorAtPointer();
  };
  const clearPointerFocus = ({ relatedTarget }) => {
    if (options.definition.pointer !== false && focusOwner === "pointer" && !interactionIsPinned() && !(view && relatedTarget instanceof view.Node && container.contains(relatedTarget))) {
      pointerPosition = null;
      focusOwner = null;
      const binding = cursorBinding();
      if (binding) cursorSession?.clearOwnedTransient();
      else updateFocus([]);
    }
  };
  const clearKeyboardFocus = ({ relatedTarget }) => {
    if (focusOwner === "keyboard" && !pinnedKey && !(view && relatedTarget instanceof view.Node && container.contains(relatedTarget))) {
      pointerPosition = null;
      const binding = cursorBinding();
      if (binding) cursorSession?.clearOwnedTransient();
      else updateFocus([]);
      focusOwner = null;
    }
  };
  const dismissPinnedInteractionOutside = (event) => {
    if (options.definition.pointer === false || pinnedKey === null || cursorIsPinned()) {
      return;
    }
    const path = event.composedPath();
    if (path.includes(container) || path.some(
      (target) => view && target instanceof view.Node && tooltipInstance?.contains(target)
    )) {
      return;
    }
    dismissTooltip();
  };
  const handleClick = (event) => {
    if (controlContains(event.target)) return;
    if (options.definition.pointer === false) return;
    const activeTooltip = tooltipInstance;
    const NodeConstructor = container.ownerDocument.defaultView?.Node;
    const originatedInTooltip = NodeConstructor ? event.composedPath().some(
      (target) => target instanceof NodeConstructor && activeTooltip?.contains(target)
    ) : activeTooltip?.contains(event.target);
    if (activeTooltip && originatedInTooltip) {
      return;
    }
    trackPointer(event);
    const binding = cursorBinding();
    if (binding?.mode === "free") {
      const state = cursorSession?.getState();
      if (!state) {
        updateFreeCursorAtPointer();
      }
      const current = cursorSession?.getState();
      if (binding.pin && current) {
        if (current.pinned) {
          cursorSession?.clear();
        } else {
          cursorSession?.publish({ ...current, pinned: true });
        }
      }
      options.onSelect?.(null);
      return;
    }
    const points = resolvePointerFocus(refreshPointerPosition());
    focusSource = "pointer";
    const point = points[0] ?? null;
    let pinChanged = false;
    const canPin = tooltipIsSticky() || binding?.pin === true;
    if (canPin) {
      if (interactionIsPinned()) {
        pinnedKey = null;
        pinChanged = true;
        if (binding) cursorSession?.clear();
      } else if (point) {
        pinnedKey = point.key;
        pinChanged = true;
      }
    }
    if (!(binding && canPin && pinChanged && !pinnedKey)) {
      updateFocus(points, pinChanged);
    }
    options.definition.selection?.change(point, "pointer");
    options.onSelect?.(point);
  };
  const handleKeyDown = (event) => {
    if (controlContains(event.target)) return;
    const binding = cursorBinding();
    if (event.key === "Escape" && cursorSession?.getState()) {
      event.preventDefault();
      dismissTooltip();
      return;
    }
    if (event.key === "Escape" && pinnedKey) {
      event.preventDefault();
      dismissTooltip();
      return;
    }
    if (options.definition.keyboard === false || binding?.mode === "free") {
      return;
    }
    const points = interactionPoints();
    if (!points.length) return;
    if (event.key === "Enter" || event.key === " ") {
      if (!focusedPoint) return;
      event.preventDefault();
      const point2 = focusedPoint;
      const canPin = tooltipIsSticky() || binding?.pin === true;
      if (binding?.mode === "focus" && canPin) {
        if (interactionIsPinned()) {
          pinnedKey = null;
          cursorSession?.clear();
        } else {
          pinnedKey = point2.key;
          publishFocusCursor(focusPointsForPoint(point2), true);
        }
      } else if (tooltipIsSticky()) {
        pinnedKey = pinnedKey ? null : point2.key;
        paintFocus(point2, focusPointsForPoint(point2));
      }
      options.definition.selection?.change(point2, "keyboard");
      options.onSelect?.(point2);
      return;
    }
    const focus = resolveRendererFocusStrategy(options.definition.focus);
    const point = focus ? chartPointFromNavigationOrder(
      focus.navigation(points),
      focusedPoint,
      event.key
    ) : chartPointFromSceneOrder(points, focusedPoint, event.key);
    if (point === void 0) return;
    event.preventDefault();
    pointerPosition = null;
    focusOwner = "keyboard";
    focusSource = "keyboard";
    updateFocus(point ? focusPointsForPoint(point) : []);
  };
  const handleFocus = (event) => {
    if (controlContains(event.target)) {
      if (!pinnedKey) {
        pointerPosition = null;
        updateFocus([]);
      }
      return;
    }
    if (event.target === surface?.element && suppressNextSurfaceFocus) {
      suppressNextSurfaceFocus = false;
      return;
    }
    if (options.definition.keyboard !== false && cursorBinding()?.mode !== "free" && event.target === surface?.element && !focusedPoint) {
      const focus = resolveRendererFocusStrategy(options.definition.focus);
      const points = interactionPoints();
      const point = focus ? focus.navigation(points)[0] : chartPointFromSceneOrder(points, null, "Home");
      pointerPosition = null;
      focusOwner = "keyboard";
      focusSource = "keyboard";
      updateFocus(point ? focusPointsForPoint(point) : []);
    }
  };
  const pointerListener = { handleEvent: handlePointerMove };
  const changePointerListener = (add, event) => {
    if (event === "pointerrawupdate")
      container[add ? "addEventListener" : "removeEventListener"](
        event,
        pointerListener
      );
    else if (add) container.addEventListener("pointermove", handlePointerMove);
    else container.removeEventListener("pointermove", handlePointerMove);
  };
  let pointerEvent;
  const configurePointerEvent = () => {
    const next = options.definition.pointerEvent === "pointerrawupdate" && view && "onpointerrawupdate" in view ? "pointerrawupdate" : "pointermove";
    if (next === pointerEvent) return;
    if (pointerEvent) changePointerListener(false, pointerEvent);
    pointerEvent = next;
    changePointerListener(true, pointerEvent);
  };
  configurePointerEvent();
  container.addEventListener("pointerdown", handlePointerDown);
  container.addEventListener("pointercancel", clearPointerFocus);
  container.addEventListener("mouseleave", clearPointerFocus);
  container.addEventListener("click", handleClick);
  container.addEventListener("keydown", handleKeyDown);
  container.addEventListener("focusin", handleFocus);
  container.addEventListener("focusout", clearKeyboardFocus);
  fontSet?.addEventListener?.("loadingdone", handleFontLoad);
  configureCursorController();
  render();
  configureObserver();
  container.ownerDocument.addEventListener(
    "pointerdown",
    dismissPinnedInteractionOutside,
    true
  );
  return {
    interaction,
    update(nextOptions) {
      if (destroyed) return;
      resolveTooltipInput(nextOptions.definition.tooltip);
      const fontChanged = nextOptions.measureText === void 0 && domText.refresh();
      const definitionChanged = options.definition !== nextOptions.definition;
      const sizeChanged = options.height !== nextOptions.height || options.aspectRatio !== nextOptions.aspectRatio || options.width !== nextOptions.width || options.initialWidth !== nextOptions.initialWidth;
      const layoutChanged = options.idPrefix !== nextOptions.idPrefix || options.renderer !== nextOptions.renderer || options.measureText !== nextOptions.measureText || fontChanged;
      const needsRender = definitionChanged || sizeChanged || options.ariaLabel !== nextOptions.ariaLabel || options.ariaDescription !== nextOptions.ariaDescription || options.className !== nextOptions.className || options.tabIndex !== nextOptions.tabIndex || options.idPrefix !== nextOptions.idPrefix || options.renderer !== nextOptions.renderer || options.measureText !== nextOptions.measureText || fontChanged;
      const observerChanged = options.width !== nextOptions.width || options.height !== nextOptions.height || options.aspectRatio !== nextOptions.aspectRatio;
      const pointerDisabled = options.definition.pointer !== false && nextOptions.definition.pointer === false && focusOwner === "pointer";
      options = nextOptions;
      configurePointerEvent();
      configureCursorController();
      syncTooltip();
      if (pointerDisabled) {
        pointerPosition = null;
        pinnedKey = null;
        focusOwner = null;
        updateFocus([]);
      }
      if (!tooltipIsSticky()) pinnedKey = null;
      if (needsRender) {
        render(
          false,
          layoutChanged ? "layout" : sizeChanged ? "resize" : "update"
        );
      } else {
        if (cursorBinding()) {
          applyCursorState(false);
        } else if (focusedPoint) {
          paintFocus(focusedPoint, focusPointsForPoint(focusedPoint));
        }
      }
      if (observerChanged) configureObserver();
    },
    getScene: () => scene,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      observer?.disconnect();
      unsubscribeCursor?.();
      unsubscribeCursor = void 0;
      cursorSession?.destroy();
      cursorSession = void 0;
      cursorMode = void 0;
      cursorMatch = void 0;
      cursorExtension = void 0;
      fontSet?.removeEventListener?.("loadingdone", handleFontLoad);
      if (renderFrame !== void 0) {
        view?.cancelAnimationFrame?.(renderFrame);
      }
      destroyTooltip();
      destroyHostControls();
      unsubscribePresentation?.();
      unsubscribePresentation = void 0;
      surface?.destroy();
      runtime.destroy();
      if (pointerEvent) changePointerListener(false, pointerEvent);
      container.removeEventListener("pointerdown", handlePointerDown);
      container.removeEventListener("pointercancel", clearPointerFocus);
      container.removeEventListener("mouseleave", clearPointerFocus);
      container.removeEventListener("click", handleClick);
      container.removeEventListener("keydown", handleKeyDown);
      container.removeEventListener("focusin", handleFocus);
      container.removeEventListener("focusout", clearKeyboardFocus);
      container.ownerDocument.removeEventListener(
        "pointerdown",
        dismissPinnedInteractionOutside,
        true
      );
      container.replaceChildren();
      if (ownsPosition && container.style.position === "relative") {
        container.style.position = previousPosition;
      }
    }
  };
  function createScene() {
    const size = currentSize();
    const width = size.width ?? (hasRendered ? scene.width : options.initialWidth ?? 640);
    return runtime.render(
      options.definition,
      {
        width,
        height: options.height ?? (isPositiveFiniteNumber(options.aspectRatio) ? width / options.aspectRatio : size.height ?? (hasRendered ? scene.height : 320))
      },
      {
        measureText: options.measureText ?? domText.measureText,
        typography: domText.typography()
      }
    );
  }
  function syncHostControls() {
    const retained = /* @__PURE__ */ new Set();
    for (const control of scene.controls ?? []) {
      const extension = control.extension;
      const identity = `${extension.id}:${control.key}`;
      retained.add(identity);
      let current = controlInstances.get(identity);
      if (current && current.extension !== extension) {
        current.instance.destroy();
        controlInstances.delete(identity);
        current = void 0;
      }
      if (!current) {
        current = {
          extension,
          instance: extension.create({
            container,
            surface,
            setStateFocus
          })
        };
        controlInstances.set(identity, current);
      }
      current.instance.update(control, scene);
    }
    for (const [identity, current] of controlInstances) {
      if (retained.has(identity)) continue;
      current.instance.destroy();
      controlInstances.delete(identity);
    }
  }
  function setStateFocus(focus) {
    if (destroyed) return;
    if (focus !== null && !surface?.supportsStateFocus) {
      throw new TypeError("Renderer does not support independent state focus");
    }
    emphasisFocus = focus ?? void 0;
    paintFocus(
      focusedPoint,
      focusedPoint ? focusPointsForPoint(focusedPoint) : [],
      false
    );
  }
  function destroyHostControls() {
    for (const current of controlInstances.values()) {
      current.instance.destroy();
    }
    controlInstances.clear();
  }
  function controlContains(target) {
    for (const current of controlInstances.values()) {
      if (current.instance.contains?.(target)) return true;
    }
    return false;
  }
  function resolvePointerFocus(position) {
    if (!position) return [];
    const { x, y } = position;
    const maxDistance = options.definition.maxFocusDistance ?? 48;
    const points = interactionPoints();
    const focus = resolveRendererFocusStrategy(options.definition.focus);
    const focused = resolveChartPointerFocus(
      interactionScene,
      focus,
      x,
      y,
      maxDistance,
      points
    );
    if (focused) return focused;
    const presentationPoints = surface?.getPresentationPoints?.();
    const candidate = presentationPoints !== void 0 ? nearestPoint(points, x, y, maxDistance) : spatialIndex && interactionScene === scene ? spatialIndex.findNearest(x, y, maxDistance) : findNearestPoint(interactionScene, x, y, maxDistance, points);
    const point = candidate ? restoreChartFocusPoint(points, candidate) : null;
    return point ? [point] : [];
  }
  function interactionPoints() {
    const points = surface?.getPresentationPoints?.() ?? interactionScene.points;
    return viewportInteractionPoints(scene, points);
  }
  function focusPointsForPoint(point, points = interactionPoints()) {
    return resolveRendererFocusStrategy(options.definition.focus)?.group(points, {
      point
    }) ?? [point];
  }
  function subscribeToPresentation() {
    unsubscribePresentation = surface?.subscribePresentationPoints?.(
      handlePresentationPoints
    );
  }
  function handlePresentationPoints(points) {
    if (destroyed || renderingSurface || paintingFocus) return;
    if (cursorBinding()) {
      applyCursorState(false);
      return;
    }
    if (pointerPosition && pinnedKey === null) {
      updateFocus(resolvePointerFocus(pointerPosition), true);
      return;
    }
    if (!focusedPoint) return;
    const visiblePoints = viewportInteractionPoints(scene, points);
    const point = restoreChartFocusPoint(visiblePoints, focusedPoint);
    updateFocus(point ? focusPointsForPoint(point, visiblePoints) : [], true);
  }
  function paintTooltip(point, points) {
    const input = resolveTooltipInput(options.definition.tooltip);
    if (!input || !point || !surface) {
      tooltipInstance?.hide();
      return;
    }
    if (tooltipExtension !== input.extension || !tooltipInstance) {
      destroyTooltip();
      tooltipExtension = input.extension;
      const tooltipMotionCapability = surface.renderer.capabilities?.tooltipMotion;
      tooltipInstance = input.extension.create({
        container,
        motion: tooltipMotionCapability?.protocol === 1 ? tooltipMotionCapability.createController({
          container,
          transition: resolveTooltipMotion
        }) : void 0,
        dismiss: dismissTooltip,
        bodyChange: () => options.onTooltipBodyChange
      });
    }
    const instance = tooltipInstance;
    instance.update(input.options);
    instance.paint({
      point,
      points,
      scene,
      surface,
      pointer: pointerPosition,
      focus: {
        primary: point,
        group: points,
        source: focusSource,
        pinned: interactionIsPinned()
      },
      pinned: interactionIsPinned()
    });
  }
  function resolveTooltipMotion() {
    const definition = options.definition.motion;
    if (definition === false) return false;
    return typeof definition === "function" ? void 0 : definition?.transition;
  }
  function syncTooltip() {
    const input = resolveTooltipInput(options.definition.tooltip);
    if (!input) {
      tooltipInstance?.update(emptyTooltipOptions);
      tooltipInstance?.hide();
    } else if (input.extension !== tooltipExtension) {
      destroyTooltip();
    } else {
      tooltipInstance?.update(input.options);
    }
  }
  function destroyTooltip() {
    tooltipInstance?.destroy();
    tooltipInstance = void 0;
    tooltipExtension = void 0;
  }
  function tooltipIsSticky() {
    const input = resolveTooltipInput(options.definition.tooltip);
    return Boolean(input && input.options.sticky !== false);
  }
  function tooltipTracksPointer() {
    const input = resolveTooltipInput(options.definition.tooltip);
    const anchor = input?.options.anchor;
    return anchor === "pointer" || typeof anchor === "function" || typeof anchor === "object" && (anchor.x === "pointer" || anchor.y === "pointer");
  }
}
const emptyTooltipOptions = {};
function createHostedScene(scene) {
  const fallbackKeys = new Set(
    (scene.controls ?? []).flatMap(
      (control) => control.fallbackNodeKey ? [control.fallbackNodeKey] : []
    )
  );
  if (!fallbackKeys.size) return scene;
  return {
    ...scene,
    nodes: scene.nodes.filter((node) => !fallbackKeys.has(node.key))
  };
}
function isPointerResolution(target) {
  return "position" in target && "point" in target && "points" in target;
}
function resolveTooltipInput(input) {
  if (!input) return null;
  const extension = "create" in input ? input : input.use;
  if (extension.__chartTooltipHost !== "dom") {
    throw new TypeError(
      "DOM chart hosts require a tooltip extension from @tanstack/charts/tooltip."
    );
  }
  const domExtension = extension;
  return "create" in input ? {
    extension: domExtension,
    options: emptyTooltipOptions
  } : {
    extension: domExtension,
    options: input
  };
}
function isPositiveFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
function sameFocusObservation(first, second) {
  return sameChartPointIdentity(first, second) && Object.is(first?.datum, second?.datum);
}
function cssPixelLength(value) {
  return cssPixelValue(value) ?? 0;
}
function contentBoxDimension(computedSize, boxSizing, boundingSize, padding, border) {
  const resolvedSize = isPositiveFiniteNumber(boundingSize) ? cssPixelValue(computedSize) : void 0;
  const size = resolvedSize === void 0 ? (boundingSize ?? 0) - padding - border : resolvedSize - (boxSizing === "border-box" ? padding + border : 0);
  return isPositiveFiniteNumber(size) ? size : void 0;
}
function cssPixelValue(value) {
  const match = /^(-?(?:\d+(?:\.\d*)?|\.\d+))px$/i.exec(value?.trim() ?? "");
  if (!match) return void 0;
  const length = Number(match[1]);
  return Number.isFinite(length) ? length : void 0;
}
function positiveFiniteNumber(value) {
  return isPositiveFiniteNumber(value) ? value : void 0;
}
function resolveRendererFocusStrategy(focus) {
  if (focus === false) return focusDisabled;
  return resolveChartFocusStrategy(focus);
}
function plotContains(scene, position) {
  return position.x >= scene.chart.x && position.x <= scene.chart.x + scene.chart.width && position.y >= scene.chart.y && position.y <= scene.chart.y + scene.chart.height;
}
function resolveAnimation(animation, container, reason) {
  const configured = animation === true ? {} : animation || void 0;
  if (!configured) return void 0;
  if (reason === "layout") return void 0;
  if (reason === "resize" && configured.resize !== true) return void 0;
  if ((configured.respectReducedMotion ?? true) && container.ownerDocument.defaultView?.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches) {
    return void 0;
  }
  const { resize: _resize, ...resolved } = configured;
  return resolved;
}
export {
  mountChartRenderer,
  resolveChartRenderer
};
