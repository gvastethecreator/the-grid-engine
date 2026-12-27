import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "the-grid-engine/styles.css";
import { AcceptanceHarness } from "./acceptance";
import { EnginePlayground } from "./engine-playground";
import { PerfHarness } from "./perf";

const root = document.getElementById("root");
if (!root) {
  throw new Error("playground: missing #root mount node");
}

const page = new URLSearchParams(window.location.search).get("page");

createRoot(root).render(
  <StrictMode>
    {page === "acceptance" ? (
      <AcceptanceHarness />
    ) : page === "perf" ? (
      <PerfHarness />
    ) : (
      <EnginePlayground />
    )}
  </StrictMode>,
);
