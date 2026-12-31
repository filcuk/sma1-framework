import { reconcileChartSvg, reconcileChartSvgFragment } from "./reconcile.js";
import { renderChartSvg } from "./svg.js";
import {
  focusedNodeKeys,
  resolveFocusScene,
  selectedFocusChildren
} from "./focus-layer.js";
import { isDefaultFocusLayer } from "./default-focus-internal.js";
import { withSvgRenderChildren } from "./svg-render-context-internal.js";
import { resolveFocusGuides } from "./focus-presentation.js";
import { renderFocusGuideLayer } from "./svg-renderer.js";
import {
  renderFocusGuideLayerWithRenderer,
  renderSvgFocusLayerWithRenderer
} from "./svg-focus-guide-serializer.js";
import {
  detachSvgFocusGuideLayers,
  ensureSvgFocusGuideLayer,
  removeSvgFocusGuideLayer,
  restoreSvgFocusGuideLayers
} from "./svg-focus-guide-layer.js";
import { resolveMarkStateScene } from "./mark-state.js";
import { resolveMarkStateTransition } from "./mark-state-transition.js";
import { viewportTranslationChanged } from "./scene-point-map.js";
import { svgClientToScene } from "./svg-coordinates.js";
function createSvgChartRenderer(renderSvg = renderChartSvg) {
  const renderer = {
    id: "svg",
    prerender: (scene, options) => renderWithFocus(scene, options, null, renderSvg),
    mount(container) {
      let cancelAnimation = () => {
      };
      let cancelFocusAnimation = () => {
      };
      let scene;
      let renderOptions;
      let stateTransition;
      let markStatePainted = false;
      let retargetedFocus = false;
      let currentFocus = null;
      let eagerFocus = false;
      const svgElement = () => {
        const svg = container.querySelector("svg.ts-chart");
        if (!svg) {
          throw new Error(
            "The SVG renderer must produce an svg.ts-chart root element."
          );
        }
        return svg;
      };
      const prepareAnimatedFocus = () => {
        if (eagerFocus) return;
        eagerFocus = true;
        if (!scene || !renderOptions) return;
        paintSvgFocus(
          svgElement(),
          scene,
          currentFocus,
          renderOptions,
          renderSvg,
          "all"
        );
      };
      const surface = {
        renderer,
        supportsStateFocus: true,
        get element() {
          return svgElement();
        },
        render(nextScene, options) {
          const viewportMoved = Boolean(
            scene && viewportTranslationChanged(scene, nextScene)
          );
          if (options.animation) prepareAnimatedFocus();
          cancelAnimation();
          cancelFocusAnimation();
          cancelFocusAnimation = () => {
          };
          const retainsFocusGuideLayers = Boolean(scene?.focusGuides?.length);
          const focusGuideLayers = retainsFocusGuideLayers ? detachSvgFocusGuideLayers(svgElement()) : {};
          cancelAnimation = reconcileChartSvg(
            container,
            eagerFocus ? renderSvg(nextScene, options) : renderWithFocus(nextScene, options, currentFocus, renderSvg),
            viewportMoved ? void 0 : options.animation
          );
          if (retainsFocusGuideLayers) {
            restoreSvgFocusGuideLayers(
              svgElement(),
              focusGuideLayers,
              (placement) => nextScene.focusGuides?.some(
                (guide) => guide.placement === placement
              ) === true
            );
          }
          scene = nextScene;
          renderOptions = options;
          stateTransition = void 0;
          markStatePainted = false;
          retargetedFocus = false;
        },
        clientToScene(scene2, clientX, clientY) {
          return svgClientToScene(svgElement(), scene2, clientX, clientY);
        },
        paintFocus(focus, pointer, cursor, options) {
          if (!scene || !renderOptions) return;
          const state = resolveMarkStateScene(
            scene,
            focus,
            pointer,
            options?.stateFocus
          );
          const resolved = resolveFocusScene(state.scene, focus);
          const previousTransition = stateTransition;
          const transition = resolveMarkStateTransition(
            state.transition ?? previousTransition,
            container
          );
          if (transition) prepareAnimatedFocus();
          if (resolved.scene !== scene || markStatePainted || retargetedFocus || previousTransition) {
            cancelFocusAnimation();
            cancelFocusAnimation = () => {
            };
            const focusGuideLayers = detachSvgFocusGuideLayers(svgElement());
            cancelAnimation();
            cancelAnimation = reconcileChartSvg(
              container,
              eagerFocus ? renderSvg(resolved.scene, renderOptions) : renderWithFocus(
                resolved.scene,
                renderOptions,
                focus,
                renderSvg
              ),
              transition
            );
            restoreSvgFocusGuideLayers(svgElement(), focusGuideLayers);
          }
          retargetedFocus = resolved.retargeted;
          markStatePainted = state.scene !== scene;
          stateTransition = state.scene !== scene ? state.transition ?? previousTransition : void 0;
          currentFocus = focus;
          paintSvgFocus(
            svgElement(),
            resolved.scene,
            focus,
            renderOptions,
            renderSvg,
            !eagerFocus
          );
          cancelFocusAnimation();
          cancelFocusAnimation = paintSvgFocusGuides(
            svgElement(),
            resolved.scene,
            focus,
            pointer,
            cursor,
            renderOptions,
            renderSvg
          );
          return resolved.scene;
        },
        destroy() {
          cancelAnimation();
          cancelFocusAnimation();
        }
      };
      return surface;
    }
  };
  return renderer;
}
const svgChartRenderer = createSvgChartRenderer();
function paintSvgFocus(svg, scene, focus, options, renderSvg, deferDefaultFocus) {
  const sceneLayers = collectFocusLayers(scene.nodes);
  const elements = svg.querySelectorAll(
    "[data-ts-focus-layer]:not([data-ts-focus-guide-layer])"
  );
  elements.forEach((element, index) => {
    const layer = sceneLayers[index];
    if (layer && deferDefaultFocus && isDefaultFocusLayer(layer)) {
      const children = deferDefaultFocus === "all" ? layer.children : focus ? selectedFocusChildren(layer, focus) : [];
      const existing = [...element.children].filter(
        (child) => child.localName === "circle"
      );
      if (existing.length !== children.length || existing.some(
        (child, index2) => child.getAttribute("data-ts-key") !== children[index2]?.key
      )) {
        reconcileChartSvgFragment(
          element,
          renderSvgFocusLayerWithRenderer(
            svg,
            scene,
            { ...layer, children },
            options,
            renderSvg
          )
        );
      }
    }
    const visible = layer ? focusedNodeKeys(layer, focus) : /* @__PURE__ */ new Set();
    element.setAttribute(
      "visibility",
      focus && visible.size ? "visible" : "hidden"
    );
    element.querySelectorAll("[data-ts-key]").forEach((child) => {
      if (child.localName === "defs") return;
      const key = child.dataset.tsKey;
      const visibility = key && visible.has(key) ? "visible" : "hidden";
      if (child.getAttribute("visibility") !== visibility) {
        child.setAttribute("visibility", visibility);
      }
    });
  });
}
function renderWithFocus(scene, options, focus, renderSvg) {
  return withSvgRenderChildren(
    options,
    (layer) => isDefaultFocusLayer(layer) ? focus ? selectedFocusChildren(layer, focus) : [] : void 0,
    () => renderSvg(scene, options)
  );
}
function paintSvgFocusGuides(svg, scene, focus, pointer, cursor, renderOptions, renderSvg) {
  const presentation = resolveFocusGuides(scene, focus, pointer, cursor);
  const cancellations = [];
  for (const placement of ["under", "over"]) {
    if (!scene.focusGuides?.some((guide) => guide.placement === placement)) {
      removeSvgFocusGuideLayer(svg, placement);
      continue;
    }
    const layer = ensureSvgFocusGuideLayer(svg, placement);
    const nodes = presentation[placement];
    if (!nodes.length) {
      layer.setAttribute("visibility", "hidden");
      continue;
    }
    const markup = renderSvg === renderChartSvg ? renderFocusGuideLayer(nodes, placement, renderOptions.idPrefix ?? "") : renderFocusGuideLayerWithRenderer(
      svg,
      scene,
      nodes,
      placement,
      renderOptions,
      renderSvg
    );
    cancellations.push(reconcileChartSvgFragment(layer, markup));
  }
  return () => cancellations.forEach((cancel) => cancel());
}
function collectFocusLayers(nodes) {
  const layers = [];
  for (const node of nodes) {
    if (node.kind !== "group") continue;
    if (node.focus) {
      layers.push(node);
    } else {
      layers.push(...collectFocusLayers(node.children));
    }
  }
  return layers;
}
export {
  createSvgChartRenderer,
  svgChartRenderer
};
