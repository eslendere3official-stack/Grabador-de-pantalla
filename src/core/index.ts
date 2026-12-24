/**
 * Exportación de módulos del core de SCREENREC
 */

export { ScreenRecorder, recorder } from "./recorder";
export {
  getDisplayStream,
  calculateCanvasDimensions,
  createCanvas,
  drawFrame,
  createCanvasStream,
  combineStreams,
  getWebcamStream,
} from "./stream";
export { MicMonitor } from "./mic-monitor";
export type { MicStatus } from "./mic-monitor";
export {
  isPro,
  clearLegacyData,
  getDailyLimitSeconds,
  getUsedSeconds,
  getRemainingSeconds,
  getRecordingLimitSeconds,
  canRecord,
  consumeSeconds,
  resetUsage,
} from "./usage";
export { library, RecordingLibrary } from "./library";
export type { LibraryItem } from "./library";
export {
  createRecordingStore,
  isPersistenceAvailable,
  estimateStorage,
  requestPersistentStorage,
  MemoryStore,
  IndexedDbStore,
} from "./storage";
export type { RecordingStore, StoredRecording } from "./storage";
export { isCheckoutReady, activateLicense, refreshLicense, deactivateLicense } from "./license";
