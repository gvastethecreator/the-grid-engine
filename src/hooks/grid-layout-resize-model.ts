import { COLLISION_MAX_ITERATIONS, COLLISION_MAX_PUSH_ITEMS } from "../constants";
import type { Layout } from "../layout-types";
import {
  collectChangedIds,
  evaluateLayoutCandidate,
  evaluateLocalCandidate,
  getLayoutItem,
  resolveResizeOperation,
  stopAtGridEdge,
  type LayoutResolution,
} from "../utils/collision";
import {
  applyLayoutConstraints,
  layoutPolicyAllowsOverlap,
  layoutPolicyConstraints,
  relayoutConstrainedItems,
  resolvedLayoutMeetsConstraints,
  type LayoutPolicy,
} from "../utils/constraints";


/** Requested grid box of the resized item. */
export interface ResizeTarget {
  w: number;
  h: number;
  x: number;
  y: number;
}

/** Input of `resolveGridResize`: one preview `frame`, or the `stop` that ends the resize. */
export type ResolveGridResizeInput =
  | {
      phase: "frame";
      policy: LayoutPolicy;
      /** Layout when the resize started. */
      originalLayout: Layout;
      itemId: string;
      target: ResizeTarget;
    }
  | {
      phase: "stop";
      policy: LayoutPolicy;
      /** Layout when the resize started. */
      originalLayout: Layout;
      /** Last frame result that was valid, or null when no frame applied. */
      lastValidDraft: Layout | null;
      itemId: string;
      /** Last requested box, or null when the pointer never asked for one. */
      target: ResizeTarget | null;
    };

const reject = (
  layout: Layout,
  unresolvedIds: string[],
  reason: LayoutResolution["reason"],
): LayoutResolution => ({ status: "rejected", layout, changedIds: [], unresolvedIds, reason });

/**
 * Resolves one resize step without React. `frame` applies the item constraints, pushes
 * neighbours within the policy's preview budget, and re-applies constraints; a rejected
 * frame keeps the last preview. `stop` repeats that without a budget, then falls back to
 * the last valid frame, then to the original layout.
 */
export function resolveGridResize(input: ResolveGridResizeInput): LayoutResolution {
  const { policy, originalLayout, itemId } = input;
  const constraints = layoutPolicyConstraints(policy);
  const allowOverlap = layoutPolicyAllowsOverlap(policy);
  const collision = { allowOverlap, cols: policy.cols, maxRows: policy.maxRows };
  const localBase = !policy.compactType && policy.collisionMode !== "fluid" ? originalLayout : undefined;
  const evaluate = localBase ? evaluateLocalCandidate : evaluateLayoutCandidate;
  const settle = (layout: Layout) =>
    relayoutConstrainedItems(layout, constraints, policy.itemConstraints, "resize", collision, localBase);
  const current = getLayoutItem(originalLayout, itemId);

  const resizeTo = (target: ResizeTarget, budget: { iterations: number; pushItems: number }) => {
    if (!current) return { constrained: null, resolution: null };
    const bounded =
      policy.resizeNeighbors === "shrink" && !allowOverlap
        ? stopAtGridEdge(current, target, policy.cols, policy.maxRows)
        : target;
    const constrained = applyLayoutConstraints({
      item: { ...current, ...bounded },
      constraints,
      itemConstraints: policy.itemConstraints?.[itemId],
      operation: "resize",
    });
    const next = constrained.status !== "rejected" ? constrained.layout[0] : undefined;
    if (!next) return { constrained, resolution: null };
    const resolution = resolveResizeOperation({
      originalLayout,
      itemId,
      w: next.w,
      h: next.h,
      x: next.x,
      y: next.y,
      cols: policy.cols,
      compactType: policy.compactType ?? null,
      allowOverlap,
      preventCollision: policy.collisionMode === "blocking",
      maxRows: policy.maxRows,
      maxIterations: budget.iterations,
      maxPushItems: budget.pushItems,
      resizeNeighbors: policy.resizeNeighbors,
      acceptsItem: (item) =>
        resolvedLayoutMeetsConstraints([item], constraints, policy.itemConstraints, "resize")
          .length === 0,
    });
    return { constrained, resolution };
  };

  if (input.phase === "frame") {
    if (!current) return reject(originalLayout, [itemId], "not-found");
    const { constrained, resolution } = resizeTo(input.target, {
      iterations: policy.collisionMaxIterations ?? COLLISION_MAX_ITERATIONS,
      pushItems: policy.collisionMaxPushItems ?? COLLISION_MAX_PUSH_ITEMS,
    });
    if (!resolution) {
      return reject(originalLayout, constrained?.unresolvedIds ?? [itemId], constrained?.reason ?? "constraint");
    }
    if (resolution.status === "rejected") return resolution;
    const settled = settle(resolution.layout);
    if (settled.status === "rejected") return reject(originalLayout, settled.unresolvedIds, "constraint");
    // A frame always reports "applied": it replaces the preview even when nothing moved.
    return {
      status: "applied",
      layout: settled.layout,
      changedIds: collectChangedIds(originalLayout, settled.layout),
      unresolvedIds: [],
    };
  }

  const { resolution } = input.target
    ? resizeTo(input.target, {
        iterations: Number.POSITIVE_INFINITY,
        pushItems: Number.POSITIVE_INFINITY,
      })
    : { resolution: null };
  const lastValidDraft = input.lastValidDraft ?? originalLayout;
  const candidate =
    resolution && resolution.status !== "rejected"
      ? resolution
      : evaluate(originalLayout, lastValidDraft, collision);
  const candidateLayout = candidate.status === "rejected" ? originalLayout : candidate.layout;

  const accept = (layout: Layout): LayoutResolution => {
    const changedIds = collectChangedIds(originalLayout, layout);
    return {
      status: changedIds.length === 0 ? "unchanged" : "applied",
      layout,
      changedIds,
      unresolvedIds: [],
    };
  };

  const settled = settle(candidateLayout);
  if (settled.status !== "rejected") return accept(settled.layout);

  const draftSettled = settle(lastValidDraft);
  if (draftSettled.status !== "rejected") return accept(draftSettled.layout);

  return reject(originalLayout, settled.unresolvedIds, "constraint");
}
