import { useCallback, useEffect, useRef, useState } from "react";
import type { Layout, LayoutItem } from "../layout-types";
import { MIN_DRAG_DISTANCE } from "../constants";
import { layoutsAreEqual } from "./use-grid-layout";
import { useExternalDropSession, type ExternalDropSession } from "./use-external-drop-session";
import { cloneLayout } from "../utils/collision";
import { createGridGeometry, resolveGridPadding } from "../utils/grid-geometry";
import {
  proposeGridTransfer,
  type GridTransferProposal,
} from "../utils/layout-transfer";

/** Origin and destination layouts plus the destination geometry and rules used to resolve a transfer. */
export interface UseGridTransferOptions {
  origin: Layout;
  destination: Layout;
  destinationCols: number;
  destinationMaxRows?: number;
  destinationWidth: number;
  destinationRowHeight: number;
  destinationMargin?: [number, number];
  destinationPadding?: [number, number];
  destinationStepX?: number;
  destinationStepY?: number;
  destinationAspectRatio?: number;
  destinationAllowedRegion?: import("../utils/constraints").LayoutConstraints["allowedRegion"];
  collisionMode?: import("../layout-types").CollisionMode;
  destinationCustom?: import("../utils/constraints").LayoutConstraints["custom"];
  destinationItemConstraints?: Record<
    string,
    NonNullable<import("../utils/layout-transfer").SharedPlacementConstraints["itemConstraints"]>
  >;
  destinationCollisionMode?: import("../layout-types").CollisionMode;
  destinationTransformScale?: number;
  dragMinDistance?: number;
  originSnapshotId?: string;
  destinationSnapshotId?: string;
  onProposal?: (proposal: GridTransferProposal, event: PointerEvent | null) => void;
}

function itemConstraintsEqual(
  left?: UseGridTransferOptions["destinationItemConstraints"],
  right?: UseGridTransferOptions["destinationItemConstraints"],
): boolean {
  const a = left ?? {};
  const b = right ?? {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    const first = a[key];
    const second = b[key];
    if (!first && !second) continue;
    if (!first || !second) return false;
    if (
      first.stepX !== second.stepX ||
      first.stepY !== second.stepY ||
      first.maxRows !== second.maxRows ||
      first.aspectRatio !== second.aspectRatio ||
      first.custom !== second.custom
    ) {
      return false;
    }
    if (JSON.stringify(first.allowedRegion ?? null) !== JSON.stringify(second.allowedRegion ?? null)) {
      return false;
    }
  }
  return true;
}

function snapshotGeometry(current: UseGridTransferOptions) {
  const margin: [number, number] = current.destinationMargin ?? [0, 0];
  return {
    cols: current.destinationCols,
    rowHeight: current.destinationRowHeight,
    width: current.destinationWidth,
    scale: current.destinationTransformScale ?? 1,
    maxRows: current.destinationMaxRows,
    collisionMode: current.destinationCollisionMode ?? current.collisionMode,
    padding: resolveGridPadding(margin, current.destinationPadding),
    margin,
    stepX: current.destinationStepX,
    stepY: current.destinationStepY,
    aspectRatio: current.destinationAspectRatio,
    allowedRegion: current.destinationAllowedRegion,
    custom: current.destinationCustom,
    itemConstraints: current.destinationItemConstraints,
  };
}

/** Refs for both grids, the item in flight, and `begin`/`cancel` for custom starts. */
export interface UseGridTransferResult {
  originRef: (node: HTMLElement | null) => void;
  destinationRef: (node: HTMLElement | null) => void;
  droppingItem: LayoutItem | null;
  activeItemId: string | null;
  begin: (itemId: string, pointerId: number) => void;
  cancel: () => void;
}

const TRANSFER_YIELD_ATTR = "data-tiled-engine-transfer";

function markOriginYield(node: HTMLElement | null, itemId: string) {
  node?.setAttribute(TRANSFER_YIELD_ATTR, itemId);
}

function clearOriginYield(node: HTMLElement | null) {
  node?.removeAttribute(TRANSFER_YIELD_ATTR);
}

/**
 * Pointer coordinator for moving a tile between two controlled grids. It starts from a
 * primary-button drag on an eligible origin tile (not a resize handle, button, or static
 * item), ignores hidden or zero-size destinations, and reports one joint proposal through
 * `onProposal`; the parents decide whether to accept it.
 *
 * @example
 * const t = useGridTransfer({ origin, destination, destinationCols: 12, destinationWidth: 600,
 *   destinationRowHeight: 80, onProposal: (p) => { if (p.status === "applied") apply(p); } });
 * // <div ref={t.originRef}>…</div> <div ref={t.destinationRef}>…</div>
 */
export function useGridTransfer(options: UseGridTransferOptions): UseGridTransferResult {
  const originNodeRef = useRef<HTMLElement | null>(null);
  const destinationNodeRef = useRef<HTMLElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const itemIdRef = useRef<string | null>(null);
  const lockRef = useRef(false);
  const capturedOriginRef = useRef<Layout>([]);
  const capturedDestinationRef = useRef<Layout>([]);
  const capturedOriginSnapshotIdRef = useRef<string | undefined>(undefined);
  const capturedDestinationSnapshotIdRef = useRef<string | undefined>(undefined);
  const capturedGeometryRef = useRef<{
    cols: number;
    rowHeight: number;
    width: number;
    scale: number;
    maxRows?: number;
    collisionMode?: import("../layout-types").CollisionMode;
    padding: [number, number];
    margin: [number, number];
    stepX?: number;
    stepY?: number;
    aspectRatio?: number;
    allowedRegion?: import("../utils/constraints").LayoutConstraints["allowedRegion"];
    custom?: import("../utils/constraints").LayoutConstraints["custom"];
    itemConstraints?: UseGridTransferOptions["destinationItemConstraints"];
  } | null>(null);
  const pendingActiveRef = useRef(false);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const transferSessionRef = useRef<ExternalDropSession | null>(null);
  const [droppingItem, setDroppingItem] = useState<LayoutItem | null>(null);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const onProposalRef = useRef(options.onProposal);
  onProposalRef.current = options.onProposal;

  const originDownRef = useRef<(event: PointerEvent) => void>(() => undefined);
  originDownRef.current = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (
      target.closest(
        "button, a, input, textarea, select, [contenteditable], .grid-engine-resize-handle",
      )
    ) {
      return;
    }
    const itemId = target.closest("[data-grid-id]")?.getAttribute("data-grid-id");
    if (!itemId) return;
    const item = optionsRef.current.origin.find((entry) => entry.i === itemId);
    if (!item || item.static || item.isDraggable === false) return;
    if (pointerIdRef.current !== null) return;
    startPointRef.current = { x: event.clientX, y: event.clientY };
    begin(itemId, event.pointerId, true);
  };

  const originRef = useCallback((node: HTMLElement | null) => {
    const previous = originNodeRef.current;
    if (previous) {
      previous.removeEventListener("pointerdown", originDownListener, true);
    }
    originNodeRef.current = node;
    if (node) {
      node.addEventListener("pointerdown", originDownListener, true);
    }
  }, []);

  function originDownListener(event: PointerEvent) {
    originDownRef.current(event);
  }

  const destinationRef = useCallback((node: HTMLElement | null) => {
    destinationNodeRef.current = node;
  }, []);

  const cancel = useCallback(() => {
    lockRef.current = true;
    pointerIdRef.current = null;
    itemIdRef.current = null;
    pendingActiveRef.current = false;
    startPointRef.current = null;
    capturedGeometryRef.current = null;
    transferSessionRef.current?.stop();
    clearOriginYield(originNodeRef.current);
    setDroppingItem(null);
    setActiveItemId(null);
  }, []);

  useEffect(() => {
    if (pointerIdRef.current === null) return;
    const current = options;
    const originIdChanged =
      capturedOriginSnapshotIdRef.current != null &&
      current.originSnapshotId != null &&
      capturedOriginSnapshotIdRef.current !== current.originSnapshotId;
    const destIdChanged =
      capturedDestinationSnapshotIdRef.current != null &&
      current.destinationSnapshotId != null &&
      capturedDestinationSnapshotIdRef.current !== current.destinationSnapshotId;
    const geometry = capturedGeometryRef.current;
    const nextGeometry = snapshotGeometry(current);
    const geometryChanged =
      geometry != null &&
      (geometry.cols !== nextGeometry.cols ||
        geometry.rowHeight !== nextGeometry.rowHeight ||
        geometry.width !== nextGeometry.width ||
        geometry.scale !== nextGeometry.scale ||
        geometry.maxRows !== nextGeometry.maxRows ||
        geometry.collisionMode !== nextGeometry.collisionMode ||
        geometry.padding[0] !== nextGeometry.padding[0] ||
        geometry.padding[1] !== nextGeometry.padding[1] ||
        geometry.margin[0] !== nextGeometry.margin[0] ||
        geometry.margin[1] !== nextGeometry.margin[1] ||
        geometry.stepX !== nextGeometry.stepX ||
        geometry.stepY !== nextGeometry.stepY ||
        geometry.aspectRatio !== nextGeometry.aspectRatio ||
        JSON.stringify(geometry.allowedRegion) !== JSON.stringify(nextGeometry.allowedRegion) ||
        geometry.custom !== nextGeometry.custom ||
        !itemConstraintsEqual(geometry.itemConstraints, nextGeometry.itemConstraints));
    if (
      originIdChanged ||
      destIdChanged ||
      geometryChanged ||
      !layoutsAreEqual(capturedOriginRef.current, current.origin) ||
      !layoutsAreEqual(capturedDestinationRef.current, current.destination)
    ) {
      cancel();
    }
  }, [
    cancel,
    options,
    options.origin,
    options.destination,
    options.originSnapshotId,
    options.destinationSnapshotId,
    options.destinationCols,
    options.destinationRowHeight,
    options.destinationWidth,
    options.destinationTransformScale,
    options.destinationMaxRows,
    options.destinationItemConstraints,
    options.destinationCustom,
    options.destinationStepX,
    options.destinationStepY,
    options.destinationAspectRatio,
    options.destinationAllowedRegion,
    options.destinationPadding,
    options.destinationMargin,
    options.destinationCollisionMode,
    options.collisionMode,
  ]);

  const begin = useCallback((itemId: string, pointerId: number, pending = false) => {
    const current = optionsRef.current;
    const item = current.origin.find((entry) => entry.i === itemId);
    if (!item || item.static || item.isDraggable === false) return;
    if (pointerIdRef.current !== null && pointerIdRef.current !== pointerId) return;
    lockRef.current = false;
    itemIdRef.current = itemId;
    pointerIdRef.current = pointerId;
    pendingActiveRef.current = !pending;
    capturedOriginRef.current = cloneLayout(current.origin);
    capturedDestinationRef.current = cloneLayout(current.destination);
    capturedOriginSnapshotIdRef.current = current.originSnapshotId;
    capturedDestinationSnapshotIdRef.current = current.destinationSnapshotId;
    capturedGeometryRef.current = snapshotGeometry(current);
    transferSessionRef.current?.reset();
    setActiveItemId(itemId);
    setDroppingItem(null);
  }, []);

  const proposeAt = (itemId: string, point: { x: number; y: number }): GridTransferProposal => {
    const current = optionsRef.current;
    return proposeGridTransfer({
      origin: current.origin,
      destination: current.destination,
      itemId,
      x: point.x,
      y: point.y,
      destinationCols: current.destinationCols,
      destinationMaxRows: current.destinationMaxRows,
      stepX: current.destinationStepX,
      stepY: current.destinationStepY,
      aspectRatio: current.destinationAspectRatio,
      allowedRegion: current.destinationAllowedRegion,
      custom: current.destinationCustom,
      itemConstraints: current.destinationItemConstraints,
      collisionMode: current.destinationCollisionMode ?? current.collisionMode,
      originSnapshotId: capturedOriginSnapshotIdRef.current,
      destinationSnapshotId: capturedDestinationSnapshotIdRef.current,
      currentOriginSnapshotId: current.originSnapshotId,
      currentDestinationSnapshotId: current.destinationSnapshotId,
    });
  };

  const rejectedProposal = (itemId: string | null): GridTransferProposal => {
    const current = optionsRef.current;
    return {
      status: "rejected",
      originLayout: current.origin,
      destinationLayout: current.destination,
      changedIds: [],
      unresolvedIds: itemId ? [itemId] : [],
      reason: "constraint",
    };
  };

  transferSessionRef.current = useExternalDropSession({
    // Always on: `begin` can run and receive moves in the same tick, before a rerender.
    enabled: true,
    getContainer: () => destinationNodeRef.current,
    getScrollOrigin: () => destinationNodeRef.current ?? originNodeRef.current,
    claim: (event, phase) => {
      if (pointerIdRef.current === null) return false;
      if (phase === "escape") return true;
      if ((event as PointerEvent).pointerId !== pointerIdRef.current) return false;
      if (phase === "cancel") return true;
      if (lockRef.current) return false;
      if (phase === "up" || pendingActiveRef.current) return true;
      const start = startPointRef.current;
      const threshold = optionsRef.current.dragMinDistance ?? MIN_DRAG_DISTANCE;
      const move = event as PointerEvent;
      if (!start || Math.hypot(move.clientX - start.x, move.clientY - start.y) < threshold) {
        return false;
      }
      pendingActiveRef.current = true;
      setActiveItemId(itemIdRef.current);
      return true;
    },
    toCell: (point, rect, node) => {
      const itemId = itemIdRef.current;
      const current = optionsRef.current;
      const moving = itemId ? current.origin.find((entry) => entry.i === itemId) : undefined;
      if (!moving) return null;
      const geometry = createGridGeometry({
        cols: current.destinationCols,
        width: current.destinationWidth,
        rowHeight: current.destinationRowHeight,
        margin: current.destinationMargin ?? [0, 0],
        containerPadding: current.destinationPadding,
      });
      const local = geometry.clientToLocal(point, rect, current.destinationTransformScale, {
        left: node.scrollLeft,
        top: node.scrollTop,
      });
      return geometry.cellAt(local, moving.w);
    },
    onPreview: (point) => {
      const itemId = itemIdRef.current;
      const moving = itemId
        ? optionsRef.current.origin.find((entry) => entry.i === itemId)
        : undefined;
      if (!moving) return;
      if (!point) {
        setDroppingItem(null);
        clearOriginYield(originNodeRef.current);
        return;
      }
      const proposal = proposeAt(moving.i, point);
      if (proposal.status === "applied") {
        markOriginYield(originNodeRef.current, moving.i);
        setDroppingItem(
          proposal.destinationLayout.find((entry) => entry.i === moving.i) ?? {
            ...moving,
            x: point.x,
            y: point.y,
          },
        );
      } else {
        clearOriginYield(originNodeRef.current);
        setDroppingItem(null);
      }
    },
    onDrop: (cell, event) => {
      const itemId = itemIdRef.current;
      const activated = pendingActiveRef.current;
      lockRef.current = true;
      pointerIdRef.current = null;
      itemIdRef.current = null;
      pendingActiveRef.current = false;
      startPointRef.current = null;
      setActiveItemId(null);
      setDroppingItem(null);
      if (!itemId || !activated) return;
      const proposal = cell ? proposeAt(itemId, cell) : rejectedProposal(itemId);
      if (proposal.status === "applied") {
        markOriginYield(originNodeRef.current, itemId);
      }
      onProposalRef.current?.(proposal, event);
      queueMicrotask(() => clearOriginYield(originNodeRef.current));
    },
    onCancel: (event) => {
      const itemId = itemIdRef.current;
      cancel();
      if (event instanceof KeyboardEvent) return;
      onProposalRef.current?.(rejectedProposal(itemId), event);
    },
  });

  return {
    originRef,
    destinationRef,
    droppingItem,
    activeItemId,
    begin,
    cancel,
  };
}
