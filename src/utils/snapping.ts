/**
 * Grid Engine - Smart Snapping System
 *
 * Provides intelligent snapping for drag and resize operations.
 * Supports snapping to grid, to other elements, and visual guides.
 */

/**
 * Snap configuration options
 */
export interface SnapConfig {
  /** Enable snapping (default: true) */
  enabled: boolean;
  /** Snap to grid cells (default: true) */
  snapToGrid: boolean;
  /** Snap to other elements (default: true) */
  snapToElements: boolean;
  /** Snap threshold in pixels (default: 10) */
  threshold: number;
  /** Show snap guides (default: true) */
  showGuides: boolean;
  /** Snap to grid size (in pixels, default: auto from grid config) */
  gridSize?: number;
}

/**
 * Default snap configuration
 */
export const DEFAULT_SNAP_CONFIG: SnapConfig = {
  enabled: true,
  snapToGrid: true,
  snapToElements: false,
  threshold: 50,
  showGuides: true,
};
