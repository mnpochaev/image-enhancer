import {
  CancelTaskResponse,
  TaskRecord,
  TaskResult,
  TaskStatus,
  TaskStatusEvent,
  WorkerTaskResult
} from "./taskTypes";

export type StatusChangeCallback = (event: TaskStatusEvent) => void;

const FINAL_STATUSES = new Set<TaskStatus>(["done", "cancelled", "error"]);

function clampProgress(progress: number): number {
  if (!Number.isFinite(progress)) {
    return 0;
  }

  return Math.max(0, Math.min(100, Math.round(progress)));
}

export class TaskStore {
  private readonly tasks = new Map<string, TaskRecord>();
  private readonly callbacks = new Set<StatusChangeCallback>();

  createRecord(taskId: string, file: File): TaskRecord {
    const now = Date.now();
    const record: TaskRecord = {
      taskId,
      status: "queued",
      progress: 0,
      message: "Задача добавлена в очередь",
      updatedAt: now,
      createdAt: now,
      fileName: file.name,
      fileSize: file.size,
      inputType: file.type || "unknown"
    };

    this.tasks.set(taskId, record);
    this.emit(this.toStatusEvent(record));
    return record;
  }

  get(taskId: string): TaskRecord | undefined {
    return this.tasks.get(taskId);
  }

  getStatus(taskId: string): TaskStatusEvent | null {
    const record = this.tasks.get(taskId);
    return record ? this.toStatusEvent(record) : null;
  }

  getResult(taskId: string): TaskResult | null {
    const record = this.tasks.get(taskId);
    if (!record || record.status !== "done" || !record.result) {
      return null;
    }

    return record.result;
  }

  applyStatusEvent(event: TaskStatusEvent): TaskStatusEvent | null {
    const record = this.tasks.get(event.taskId);
    if (!record) {
      return null;
    }

    record.status = event.status;
    record.progress = clampProgress(event.progress);
    record.message = event.message;
    record.updatedAt = event.updatedAt || Date.now();
    record.error = event.error;

    const nextEvent = this.toStatusEvent(record);
    this.emit(nextEvent);
    return nextEvent;
  }

  updateStatus(
    taskId: string,
    status: TaskStatus,
    progress: number,
    message: string,
    error?: string
  ): TaskStatusEvent | null {
    return this.applyStatusEvent({
      taskId,
      status,
      progress,
      message,
      updatedAt: Date.now(),
      error
    });
  }

  setResult(taskId: string, result: WorkerTaskResult): void {
    const record = this.tasks.get(taskId);
    if (!record) {
      return;
    }

    record.result = result;
  }

  cancel(taskId: string): CancelTaskResponse {
    const record = this.tasks.get(taskId);
    if (!record) {
      return {
        taskId,
        success: false,
        status: "error",
        message: "Задача не найдена"
      };
    }

    if (FINAL_STATUSES.has(record.status)) {
      return {
        taskId,
        success: false,
        status: record.status,
        message: "Эту задачу уже нельзя отменить"
      };
    }

    this.updateStatus(taskId, "cancelled", record.progress, "Задача отменена");
    return {
      taskId,
      success: true,
      status: "cancelled",
      message: "Задача отменена"
    };
  }

  subscribe(callback: StatusChangeCallback): () => void {
    this.callbacks.add(callback);
    return () => {
      this.callbacks.delete(callback);
    };
  }

  private emit(event: TaskStatusEvent): void {
    this.callbacks.forEach((callback) => {
      try {
        callback(event);
      } catch (error) {
        console.error("Ошибка в обработчике статуса", error);
      }
    });
  }

  private toStatusEvent(record: TaskRecord): TaskStatusEvent {
    return {
      taskId: record.taskId,
      status: record.status,
      progress: record.progress,
      message: record.message,
      updatedAt: record.updatedAt,
      error: record.error
    };
  }
}
