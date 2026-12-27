import { TIMELINE_FORMAT, TIMELINE_VERSION, TimelineError, type TimelineDocument } from "./types";

type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;

/** `MIGRATIONS[n]` turns a version `n` document into version `n + 1`. Version 1 is the first. */
const MIGRATIONS: Record<number, Migration> = {};

const fail = (code: string, path: string, message: string, fix: string): never => {
  throw new TimelineError([{ severity: "error", code, path, message, fix }]);
};

/**
 * Upgrade a parsed timeline JSON to the current version, one version at a time.
 * A current document is returned as is. Throws `TimelineError` for a value that is
 * not a timeline, an unknown version, or a version newer than this package.
 * Run `validateTimeline` on the result.
 */
export function migrateTimeline(input: unknown): TimelineDocument {
  if (typeof input !== "object" || input === null || (input as { format?: unknown }).format !== TIMELINE_FORMAT) {
    fail("format", "format", "Not a the-grid-engine timeline", `Set format to "${TIMELINE_FORMAT}"`);
  }
  let doc = input as Record<string, unknown>;
  let version = doc.version as number;
  if (!Number.isInteger(version) || version < 1) {
    fail("version", "version", `Unsupported version ${JSON.stringify(version)}`, `Set version to ${TIMELINE_VERSION}`);
  }
  if (version > TIMELINE_VERSION) {
    fail("version", "version", `Version ${version} is newer than this package (${TIMELINE_VERSION})`, "Upgrade the-grid-engine");
  }
  while (version < TIMELINE_VERSION) {
    doc = { ...MIGRATIONS[version](doc), version: version + 1 };
    version += 1;
  }
  return doc as unknown as TimelineDocument;
}
