import "server-only";

/**
 * Assessment methodology (scoring + report derivation).
 *
 * CONFIDENTIAL / potentially patentable (AGENTS.md §1, §10). This module:
 *   - must only ever be imported from server code (enforced by "server-only");
 *   - must never be shipped to the browser or exposed via a public API.
 *
 * The real instrument and scoring are owner-supplied. Phase 5/6 add the
 * placeholder implementation behind this boundary.
 */
export const METHODOLOGY_VERSION = "placeholder-0";
