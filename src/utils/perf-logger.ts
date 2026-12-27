/**
 * Performance Logger Utility
 * Accumulates performance logs and allows downloading as .txt file
 */

class PerformanceLogger {
  private logs: string[] = [];
  private startTime = Date.now();
  private lastFrameTime = performance.now();
  private frameCount = 0;
  private currentFPS = 60;

  private enabled = false;

  constructor() {
    // Track FPS continuously (only in browser)
    if (typeof window !== "undefined" && this.enabled) {
      this.trackFPS();
    }
  }

  enable() {
    this.enabled = true;
    if (typeof window !== "undefined") {
      this.trackFPS();
    }
  }

  disable() {
    this.enabled = false;
  }

  isEnabled() {
    return this.enabled;
  }

  private trackFPS() {
    const measureFPS = () => {
      const now = performance.now();
      const delta = now - this.lastFrameTime;
      this.lastFrameTime = now;

      // Smooth FPS calculation
      const instantFPS = 1000 / delta;
      this.currentFPS = Math.round(this.currentFPS * 0.9 + instantFPS * 0.1);

      requestAnimationFrame(measureFPS);
    };
    requestAnimationFrame(measureFPS);
  }

  log(message: string) {
    if (!this.enabled) return;
    const timestamp = Date.now() - this.startTime;
    const logEntry = `[${timestamp}ms | ${this.currentFPS}fps] ${message}`;
    this.logs.push(logEntry);
    // console.log(`[PERF] ${logEntry}`); // Disabled for performance
  }

  warn(message: string) {
    if (!this.enabled) return;
    const timestamp = Date.now() - this.startTime;
    const logEntry = `[${timestamp}ms | ${this.currentFPS}fps] ⚠️  ${message}`;
    this.logs.push(logEntry);
    console.warn(`[PERF] ${logEntry}`);
  }

  clear() {
    this.logs = [];
    this.startTime = Date.now();
  }

  downloadLogs(filename = "grid-performance-logs.txt") {
    const header = `THE-GRID-ENGINE PERFORMANCE LOGS\nGenerated: ${new Date().toISOString()}\nTotal Logs: ${this.logs.length}\n${"=".repeat(60)}\n\n`;
    const content = header + this.logs.join("\n");
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  getLogs() {
    return this.logs;
  }

  getLogCount() {
    return this.logs.length;
  }
}

declare global {
  interface Window {
    __perfLogger?: PerformanceLogger;
  }
}

// Singleton instance
export const perfLogger = new PerformanceLogger();

// Expose globally for debugging — only in development
if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
  window["__perfLogger"] = perfLogger;
}
