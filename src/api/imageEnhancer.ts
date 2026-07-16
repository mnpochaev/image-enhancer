import EnhanceWorker from "../workers/enhance.worker?worker";
import { validateImageFile } from "../utils/browserSupport";
import { TaskStore, StatusChangeCallback } from "../utils/taskStore";
import {
  CancelTaskResponse,
  DEFAULT_ENHANCEMENT_OPTIONS,
  EnhancementOptions,
  TaskResult,
  TaskStatusEvent,
  WorkerOutgoingMessage
} from "../utils/taskTypes";

export class BrowserImageEnhancer {
  private readonly taskStore = new TaskStore();
  private readonly workers = new Map<string, Worker>();

  createTask(file: File, options: Partial<EnhancementOptions> = {}): string {
    const taskId = createTaskId();
    const taskOptions = normalizeEnhancementOptions(options);
    this.taskStore.createRecord(taskId, file);

    const validation = validateImageFile(file);
    if (!validation.supported) {
      queueMicrotask(() => {
        this.taskStore.updateStatus(taskId, "error", 100, validation.message, validation.message);
      });
      return taskId;
    }

    if (typeof Worker === "undefined") {
      const message = "Этот браузер не поддерживает Web Worker.";
      queueMicrotask(() => {
        this.taskStore.updateStatus(taskId, "error", 100, message, message);
      });
      return taskId;
    }

    try {
      const worker = new EnhanceWorker();
      this.workers.set(taskId, worker);

      worker.onmessage = (event: MessageEvent<WorkerOutgoingMessage>) => {
        this.handleWorkerMessage(event.data);
      };

      worker.onerror = (event) => {
        const message = event.message || "Во время обработки изображения произошла ошибка в Worker.";
        this.taskStore.updateStatus(taskId, "error", 100, message, message);
        this.finishWorker(taskId);
      };

      worker.postMessage({
        type: "start",
        taskId,
        file,
        options: taskOptions
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.taskStore.updateStatus(taskId, "error", 100, message, message);
      this.finishWorker(taskId);
    }

    return taskId;
  }

  getTaskStatus(taskId: string): TaskStatusEvent | null {
    return this.taskStore.getStatus(taskId);
  }

  cancelTask(taskId: string): CancelTaskResponse {
    const response = this.taskStore.cancel(taskId);

    if (response.success) {
      this.finishWorker(taskId);
    }

    return response;
  }

  getResult(taskId: string): TaskResult | null {
    return this.taskStore.getResult(taskId);
  }

  onStatusChange(callback: StatusChangeCallback): () => void {
    return this.taskStore.subscribe(callback);
  }

  private handleWorkerMessage(message: WorkerOutgoingMessage): void {
    if (message.type === "status") {
      this.taskStore.applyStatusEvent(message.event);

      if (message.event.status === "done" || message.event.status === "error") {
        this.finishWorker(message.event.taskId);
      }

      return;
    }

    this.taskStore.setResult(message.result.taskId, message.result);
  }

  private finishWorker(taskId: string): void {
    const worker = this.workers.get(taskId);
    if (!worker) {
      return;
    }

    worker.terminate();
    this.workers.delete(taskId);
  }
}

export const imageEnhancer = new BrowserImageEnhancer();

function normalizeEnhancementOptions(options: Partial<EnhancementOptions>): EnhancementOptions {
  const rawStrength = options.strength ?? DEFAULT_ENHANCEMENT_OPTIONS.strength;
  const strength = Number.isFinite(rawStrength) ? Math.max(0, Math.min(2, rawStrength)) : 1;

  return {
    strength: Math.round(strength * 10) / 10,
    demoBoost: Boolean(options.demoBoost ?? DEFAULT_ENHANCEMENT_OPTIONS.demoBoost)
  };
}

function createTaskId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `task_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}
