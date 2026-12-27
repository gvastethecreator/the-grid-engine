/**
 * Grid Engine - Drag Handles
 *
 * Pre-built drag handle components with customizable position, style, and content.
 */

"use client";

import type { CSSProperties, ReactNode } from "react";
import type { HandlePosition } from "../types";
export { getHandlePositionStyles } from "./drag-handle-position-model";
import { getHandlePositionStyles } from "./drag-handle-position-model";

export interface DragHandleProps {
  /** Additional CSS classes */
  className?: string;
  /** Custom inline styles */
  style?: CSSProperties;
  /** Position of the handle */
  position?: HandlePosition;
  /** Custom content (React nodes) */
  children?: ReactNode;
  /** Size of the handle */
  size?: number;
  /** Whether handle is enabled */
  enabled?: boolean;
  /** Callback when drag starts */
  onDragStart?: (e: React.MouseEvent | React.TouchEvent) => void;
}

/**
 * Default drag handle with icon
 * Usage: <DragHandle className="my-handle" />
 * Then set draggableHandle=".my-handle" on GridEngine
 */
export function DragHandle({
  className = "grid-engine-drag-handle",
  style,
  position,
  children,
  size = 16,
}: DragHandleProps) {
  const positionStyles = getHandlePositionStyles(position);

  return (
    <div className={className} style={{ ...positionStyles, ...style }}>
      {children || (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
          <path d="M4 6h8v1H4V6zm0 3h8v1H4V9z" />
        </svg>
      )}
    </div>
  );
}

/**
 * Minimal handle - simple lines
 */
export function MinimalHandle({
  className = "grid-engine-drag-handle grid-engine-drag-handle--minimal",
  style,
  position,
  size = 20,
}: DragHandleProps) {
  const positionStyles = getHandlePositionStyles(position, "n");

  return (
    <div className={className} style={{ ...positionStyles, ...style }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <line x1="6" y1="7" x2="14" y2="7" />
        <line x1="6" y1="10" x2="14" y2="10" />
        <line x1="6" y1="13" x2="14" y2="13" />
      </svg>
    </div>
  );
}

/**
 * Grip handle - classic dots pattern
 */
export function GripHandle({
  className = "grid-engine-drag-handle grid-engine-drag-handle--grip",
  style,
  position,
  size = 20,
}: DragHandleProps) {
  const positionStyles = getHandlePositionStyles(position);

  return (
    <div className={className} style={{ ...positionStyles, ...style }}>
      <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor">
        <circle cx="7" cy="6" r="1.5" />
        <circle cx="13" cy="6" r="1.5" />
        <circle cx="7" cy="10" r="1.5" />
        <circle cx="13" cy="10" r="1.5" />
        <circle cx="7" cy="14" r="1.5" />
        <circle cx="13" cy="14" r="1.5" />
      </svg>
    </div>
  );
}

/**
 * Dot grid handle - grid of small dots
 */
export function DotGridHandle({
  className = "grid-engine-drag-handle grid-engine-drag-handle--dots",
  style,
  position,
  size = 16,
}: DragHandleProps) {
  const positionStyles = getHandlePositionStyles(position);

  return (
    <div className={className} style={{ ...positionStyles, ...style }}>
      <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
        <circle cx="4" cy="4" r="1" />
        <circle cx="8" cy="4" r="1" />
        <circle cx="12" cy="4" r="1" />
        <circle cx="4" cy="8" r="1" />
        <circle cx="8" cy="8" r="1" />
        <circle cx="12" cy="8" r="1" />
        <circle cx="4" cy="12" r="1" />
        <circle cx="8" cy="12" r="1" />
        <circle cx="12" cy="12" r="1" />
      </svg>
    </div>
  );
}

/**
 * Corner handle - positioned in corner
 */
export function CornerHandle({
  className = "grid-engine-drag-handle grid-engine-drag-handle--corner",
  style,
  position,
  size = 24,
}: DragHandleProps) {
  const positionStyles = getHandlePositionStyles(position, "nw");

  return (
    <div className={className} style={{ ...positionStyles, ...style }}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
        <path
          d="M4 4h4v2H6v2H4V4zm0 6h2v4H4v-4zm0 6h2v2h2v2H4v-4zm6 4v-2h4v2h-4zm6 0v-2h2v-2h2v4h-4z"
          opacity="0.3"
        />
      </svg>
    </div>
  );
}

/**
 * Customizable drag handle component
 * Allows full customization of position, style, and content
 */
