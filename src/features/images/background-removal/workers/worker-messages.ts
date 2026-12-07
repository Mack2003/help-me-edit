import type { ImageWorkerPayload, ImageWorkerResult } from "@/features/images/types";
import type { WorkerCommand, WorkerEvent } from "@/types/media";
import type { BackgroundRemovalDiagnostics } from "../types/background-removal";

export interface BgWorkerResult extends ImageWorkerResult {
  diagnostics?: BackgroundRemovalDiagnostics;
  alphaMaskBuffer?: ArrayBuffer;
  maskWidth?: number;
  maskHeight?: number;
}

export type BgWorkerCommand = WorkerCommand<ImageWorkerPayload>;
export type BgWorkerEvent = WorkerEvent<BgWorkerResult>;
