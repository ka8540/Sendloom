import type { ManualConfig } from "./manualTypes";

// Legacy browser-wide flags have no owner. Reading them here could suppress a
// different account's first visit, so only use keys for the signed-in user.
function getStorageKey(userId: string, manual: ManualConfig, stage: string | null) {
  const stageSuffix = stage ? `.${stage}` : "";
  const versionSuffix = manual.version ? `.${manual.version}` : "";
  return `sendloom.manual.completed.user:${encodeURIComponent(userId)}:${manual.id}${stageSuffix}${versionSuffix}`;
}

export function isManualComplete(userId: string, manual: ManualConfig, stage: string | null) {
  try {
    return window.localStorage.getItem(getStorageKey(userId, manual, stage)) === "true";
  } catch {
    return false;
  }
}

export function markManualComplete(userId: string, manual: ManualConfig, stage: string | null) {
  try {
    window.localStorage.setItem(getStorageKey(userId, manual, stage), "true");
  } catch {
    // If storage is unavailable, the tour can still close for this visit.
  }
}
