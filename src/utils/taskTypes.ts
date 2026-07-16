export const MAX_IMAGE_PIXELS = 15_000_000;

export const TASK_STATUSES = [
  "queued",
  "loading",
  "decoding",
  "analyzing",
  "predicting",
  "enhancing",
  "encoding",
  "done",
  "cancelled",
  "error"
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface ImageFeatures {
  averageBrightness: number;
  minBrightness: number;
  maxBrightness: number;
  contrastEstimate: number;
  averageSaturation: number;
  darkPixelRatio: number;
  brightPixelRatio: number;
  dynamicRange: number;
  width: number;
  height: number;
}

export interface EnhancementParams {
  brightnessFactor: number;
  contrastFactor: number;
  saturationFactor: number;
}

export interface EnhancementOptions {
  strength: number;
  demoBoost: boolean;
}

export const DEFAULT_ENHANCEMENT_OPTIONS: EnhancementOptions = {
  strength: 1,
  demoBoost: false
};

export interface TaskStatusEvent {
  taskId: string;
  status: TaskStatus;
  progress: number;
  message: string;
  updatedAt: number;
  error?: string;
}

export interface WorkerTaskResult {
  taskId: string;
  blob: Blob;
  outputType: string;
  fileName: string;
  width: number;
  height: number;
  features: ImageFeatures;
  predictedParams: EnhancementParams;
  params: EnhancementParams;
  effectiveStrength: number;
  processingTimeMs: number;
}

export type TaskResult = WorkerTaskResult;

export interface TaskRecord extends TaskStatusEvent {
  fileName: string;
  fileSize: number;
  inputType: string;
  createdAt: number;
  result?: TaskResult;
}

export interface CancelTaskResponse {
  taskId: string;
  success: boolean;
  status: TaskStatus;
  message: string;
}

export interface WorkerStartMessage {
  type: "start";
  taskId: string;
  file: File;
  options: EnhancementOptions;
}

export type WorkerIncomingMessage = WorkerStartMessage;

export type WorkerOutgoingMessage =
  | {
      type: "status";
      event: TaskStatusEvent;
    }
  | {
      type: "result";
      result: WorkerTaskResult;
    };
