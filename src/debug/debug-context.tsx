/**
 * Grid Engine - Debug Context
 *
 * React context for managing debug state across the grid.
 */

"use client";

import { createContext, type ReactNode, useContext, useCallback, useMemo, useState } from "react";
import type { Layout, LayoutItem } from "../types";

/**
 * Debug configuration options
 */
export interface GridDebugConfig {
  /** Enable debug mode */
  enabled: boolean;
  /** Show grid lines overlay */
  showGridLines: boolean;
  /** Show grid background */
  showGrid: boolean;
  /** Show item boundaries */
  showItemBounds: boolean;
  /** Show collision detection areas */
  showCollisions: boolean;
  /** Show placeholder position */
  showPlaceholder: boolean;
  /** Enable console logging */
  enableLogging: boolean;
  /** Log level */
  logLevel: "verbose" | "info" | "warn" | "error";
  /** Highlight items on interaction */
  highlightOnInteraction: boolean;
  /** Show position coordinates on items */
  showCoordinates: boolean;
  /** Show performance metrics */
  showPerformance: boolean;
  /** Custom colors for debug elements */
  colors: {
    gridLines: string;
    itemBounds: string;
    collision: string;
    placeholder: string;
    dragging: string;
    resizing: string;
    static: string;
  };
}

/**
 * Debug information state
 */
export interface GridDebugInfo {
  /** Current layout snapshot */
  layout: Layout;
  /** Item being dragged */
  draggingItem: LayoutItem | null;
  /** Item being resized */
  resizingItem: LayoutItem | null;
  /** Active collisions */
  collisions: LayoutItem[];
  /** Last event type */
  lastEvent: string | null;
  /** Last event timestamp */
  lastEventTime: number | null;
  /** Performance metrics */
  performance: {
    lastRenderTime: number;
    averageRenderTime: number;
    renderCount: number;
    layoutChangeCount: number;
  };
  /** Grid configuration */
  gridConfig: {
    cols: number;
    rowHeight: number;
    margin: [number, number];
    containerPadding: [number, number] | null;
  };
}

/**
 * Debug context value
 */
interface GridDebugContextValue {
  config: GridDebugConfig;
  info: GridDebugInfo;
  setConfig: (config: Partial<GridDebugConfig>) => void;
  updateInfo: (info: Partial<GridDebugInfo>) => void;
  log: (level: "verbose" | "info" | "warn" | "error", message: string, data?: unknown) => void;
  reset: () => void;
}

const defaultConfig: GridDebugConfig = {
  enabled: false,
  showGridLines: true,
  showGrid: false,
  showItemBounds: false,
  showCollisions: true,
  showPlaceholder: true,
  enableLogging: true,
  logLevel: "info",
  highlightOnInteraction: true,
  showCoordinates: false,
  showPerformance: false,
  colors: {
    gridLines: "rgba(59, 130, 246, 0.1)",
    itemBounds: "rgba(34, 197, 94, 0.3)",
    collision: "rgba(239, 68, 68, 0.3)",
    placeholder: "rgba(59, 130, 246, 0.3)",
    dragging: "rgba(251, 191, 36, 0.3)",
    resizing: "rgba(168, 85, 247, 0.3)",
    static: "rgba(107, 114, 128, 0.3)",
  },
};

const defaultInfo: GridDebugInfo = {
  layout: [],
  draggingItem: null,
  resizingItem: null,
  collisions: [],
  lastEvent: null,
  lastEventTime: null,
  performance: {
    lastRenderTime: 0,
    averageRenderTime: 0,
    renderCount: 0,
    layoutChangeCount: 0,
  },
  gridConfig: {
    cols: 12,
    rowHeight: 150,
    margin: [10, 10],
    containerPadding: null,
  },
};

const GridDebugContext = createContext<GridDebugContextValue | null>(null);

export interface GridDebugProviderProps {
  children: ReactNode;
  initialConfig?: Partial<GridDebugConfig>;
}

/**
 * Provider component for grid debug context
 */
export function GridDebugProvider({ children, initialConfig }: GridDebugProviderProps) {
  const [config, setConfigState] = useState<GridDebugConfig>({
    ...defaultConfig,
    ...initialConfig,
  });

  const [info, setInfo] = useState<GridDebugInfo>(defaultInfo);

  const setConfig = useCallback((newConfig: Partial<GridDebugConfig>) => {
    setConfigState((prev) => ({ ...prev, ...newConfig }));
  }, []);

  const updateInfo = useCallback((newInfo: Partial<GridDebugInfo>) => {
    setInfo((prev) => ({
      ...prev,
      ...newInfo,
      performance: {
        ...prev.performance,
        ...newInfo.performance,
      },
      gridConfig: {
        ...prev.gridConfig,
        ...newInfo.gridConfig,
      },
    }));
  }, []);

  const log = useCallback(
    (level: "verbose" | "info" | "warn" | "error", message: string, data?: unknown) => {
      if (!(config.enabled && config.enableLogging)) return;

      const levels = ["verbose", "info", "warn", "error"];
      const currentLevelIndex = levels.indexOf(config.logLevel);
      const messageLevelIndex = levels.indexOf(level);

      if (messageLevelIndex < currentLevelIndex) return;

      const prefix = `[GridEngine:${level.toUpperCase()}]`;
      const timestamp = new Date().toISOString().slice(11, 23);

      switch (level) {
        case "error":
          console.error(`${prefix} ${timestamp}`, message, data);
          break;
        case "warn":
          console.warn(`${prefix} ${timestamp}`, message, data);
          break;
        case "info":
          console.info(`${prefix} ${timestamp}`, message, data);
          break;
        case "verbose":
          console.log(`${prefix} ${timestamp}`, message, data);
          break;
      }
    },
    [config.enabled, config.enableLogging, config.logLevel],
  );

  const reset = useCallback(() => {
    setConfigState(defaultConfig);
    setInfo(defaultInfo);
  }, []);

  const value = useMemo(
    () => ({
      config,
      info,
      setConfig,
      updateInfo,
      log,
      reset,
    }),
    [config, info, setConfig, updateInfo, log, reset],
  );

  return <GridDebugContext.Provider value={value}>{children}</GridDebugContext.Provider>;
}

/**
 * Hook to access grid debug context
 */
export function useGridDebug(): GridDebugContextValue {
  const context = useContext(GridDebugContext);
  if (!context) {
    // Return a no-op version when not inside provider
    return {
      config: { ...defaultConfig, enabled: false },
      info: defaultInfo,
      setConfig: () => {},
      updateInfo: () => {},
      log: () => {},
      reset: () => {},
    };
  }
  return context;
}
