"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { perfLogger } from "../utils/perf-logger";

function handleDownload() {
  perfLogger.downloadLogs();
}

const perfLoggerControlsContainerStyle = {
  position: "fixed",
  bottom: "16px",
  right: "16px",
  zIndex: 50,
  display: "flex",
  alignItems: "center",
  gap: "8px",
  background: "rgba(0, 0, 0, 0.9)",
  backdropFilter: "blur(8px)",
  border: "1px solid #333",
  borderRadius: "8px",
  padding: "12px",
  boxShadow: "0 4px 6px rgba(0, 0, 0, 0.3)",
} satisfies CSSProperties;

/**
 * Performance Logger Controls
 * Shows log count and allows downloading/clearing logs
 */
export function PerfLoggerControls() {
  const [logCount, setLogCount] = useState(0);

  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (!perfLogger.isEnabled()) {
      setLogCount(0);
      return;
    }

    // Update count every second
    const interval = setInterval(() => {
      setLogCount(perfLogger.getLogCount());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const handleClear = () => {
    perfLogger.clear();
    setLogCount(0);
  };

  if (logCount === 0) return null;

  return (
    <div style={perfLoggerControlsContainerStyle}>
      <span style={{ fontSize: "12px", fontFamily: "monospace", color: "#e5e5e5" }}>
        {logCount} perf logs
      </span>
      <button
        onClick={handleDownload}
        style={{
          padding: "6px 12px",
          fontSize: "12px",
          background: "#262626",
          border: "1px solid #404040",
          borderRadius: "6px",
          color: "#e5e5e5",
          cursor: "pointer",
        }}
      >
        📥 Download
      </button>
      <button
        onClick={handleClear}
        style={{
          padding: "6px 12px",
          fontSize: "12px",
          background: "#262626",
          border: "1px solid #404040",
          borderRadius: "6px",
          color: "#e5e5e5",
          cursor: "pointer",
        }}
      >
        🗑️ Clear
      </button>
    </div>
  );
}
