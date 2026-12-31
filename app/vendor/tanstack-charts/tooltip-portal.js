import {
  measureTooltip,
  pointInBounds,
  sceneToClient,
  viewportBounds
} from "./tooltip-position.js";
import {
  deferredPortalPosition,
  positionTooltip
} from "./tooltip-position-batch.js";
const portal = {
  id: "portal",
  create: createPortal
};
function createPortal(context, initialOptions) {
  let options = initialOptions;
  let listening = false;
  let usesPopover = false;
  let popoverOpen = false;
  let popoverFailed = false;
  let positionFrame;
  let positionContext;
  const { container, element } = context;
  const document = container.ownerDocument;
  const view = document.defaultView;
  const resizeObserver = view?.ResizeObserver ? new view.ResizeObserver(schedulePosition) : void 0;
  resizeObserver?.observe(element);
  function schedulePosition() {
    if (!positionContext || positionFrame !== void 0) return;
    if (!view?.requestAnimationFrame) {
      position(positionContext);
      return;
    }
    positionFrame = view.requestAnimationFrame(() => {
      positionFrame = void 0;
      if (positionContext) position(positionContext);
    });
  }
  function startListening() {
    if (listening) return;
    listening = true;
    view?.addEventListener("scroll", schedulePosition, {
      capture: true,
      passive: true
    });
    view?.addEventListener("resize", schedulePosition, { passive: true });
    view?.visualViewport?.addEventListener("scroll", schedulePosition, {
      passive: true
    });
    view?.visualViewport?.addEventListener("resize", schedulePosition, {
      passive: true
    });
    resizeObserver?.observe(container);
  }
  function stopListening() {
    if (!listening) return;
    listening = false;
    view?.removeEventListener("scroll", schedulePosition, true);
    view?.removeEventListener("resize", schedulePosition);
    view?.visualViewport?.removeEventListener("scroll", schedulePosition);
    view?.visualViewport?.removeEventListener("resize", schedulePosition);
    resizeObserver?.unobserve(container);
    if (positionFrame !== void 0) {
      view?.cancelAnimationFrame?.(positionFrame);
      positionFrame = void 0;
    }
  }
  function configureParent() {
    const showPopover2 = element.showPopover;
    if (typeof showPopover2 === "function" && !popoverFailed) {
      if (element.parentNode !== container) container.append(element);
      element.setAttribute("popover", "manual");
      element.dataset.tsChartTooltipPortal = "popover";
      element.style.zIndex = "1";
      usesPopover = true;
    } else {
      moveToFallback();
    }
    Object.assign(element.style, {
      position: "fixed",
      right: "auto",
      bottom: "auto",
      margin: "0",
      overflow: "visible"
    });
  }
  function preparePosition(next) {
    positionContext = next;
    startListening();
    configureParent();
  }
  function measurePosition(next) {
    const anchor = sceneToClient(
      next.surface.element,
      next.scene.width,
      next.scene.height,
      next.anchor
    );
    const boundary = viewportBounds(document);
    if (!anchor || boundary.right <= boundary.left || boundary.bottom <= boundary.top || !pointInBounds(anchor, boundary)) {
      return;
    }
    return () => measureTooltip(
      element,
      anchor.x,
      anchor.y,
      boundary,
      next.placement,
      next.offset
    );
  }
  function show() {
    element.removeAttribute("hidden");
    if (usesPopover && !showPopover()) {
      popoverFailed = true;
      moveToFallback();
    }
  }
  function position(next) {
    preparePosition(next);
    const measure = measurePosition(next);
    if (!measure) {
      hide(false);
      return false;
    }
    show();
    measure()();
    return true;
  }
  function deferPosition(next) {
    preparePosition(next);
    positionTooltip(() => {
      if (positionContext !== next) return;
      const measure = measurePosition(next);
      if (!measure) {
        return () => {
          if (positionContext === next) hide(false);
        };
      }
      const needsShow = element.hidden || usesPopover && !popoverIsOpen();
      const measurePlacement = () => {
        if (positionContext !== next) return;
        const write = measure();
        return () => {
          if (positionContext === next) write();
        };
      };
      if (!needsShow) return measurePlacement();
      return () => {
        if (positionContext !== next) return;
        show();
        positionTooltip(measurePlacement);
      };
    });
  }
  function moveToFallback() {
    hidePopover();
    usesPopover = false;
    element.removeAttribute("popover");
    element.dataset.tsChartTooltipPortal = "fallback";
    element.style.zIndex = "2147483647";
    const parent = document.body ?? document.documentElement;
    if (element.parentNode !== parent) parent.append(element);
  }
  function showPopover() {
    if (!usesPopover) return false;
    if (popoverIsOpen()) return true;
    try {
      ;
      element.showPopover();
      popoverOpen = true;
      return true;
    } catch {
      popoverOpen = false;
      return false;
    }
  }
  function hidePopover() {
    if (!usesPopover) return;
    try {
      if (popoverIsOpen()) {
        ;
        element.hidePopover?.();
      }
    } catch {
    }
    popoverOpen = false;
  }
  function popoverIsOpen() {
    if (!usesPopover) return false;
    try {
      return element.matches(":popover-open");
    } catch {
      return popoverOpen;
    }
  }
  function hide(stop = true) {
    hidePopover();
    element.setAttribute("hidden", "");
    if (stop) {
      positionContext = void 0;
      stopListening();
    }
  }
  configureParent();
  const instance = {
    update(nextOptions) {
      options = nextOptions;
      void options;
    },
    position,
    [deferredPortalPosition]: deferPosition,
    hide,
    destroy() {
      positionContext = void 0;
      stopListening();
      hidePopover();
      resizeObserver?.disconnect();
      usesPopover = false;
      popoverOpen = false;
      popoverFailed = false;
      element.removeAttribute("popover");
      delete element.dataset.tsChartTooltipPortal;
    }
  };
  return instance;
}
export {
  portal
};
