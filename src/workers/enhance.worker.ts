import { extractImageFeatures } from "../ml/featureExtractor";
import { applyEnhancementStrength, predictEnhancementParams } from "../ml/model";
import { decodeImageFile } from "../processing/imageDecoder";
import { encodeImage } from "../processing/imageEncoder";
import { applyEnhancement } from "../processing/imageProcessor";
import { EnhancementOptions, TaskStatus, WorkerIncomingMessage, WorkerOutgoingMessage } from "../utils/taskTypes";

const workerSelf = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerIncomingMessage>) => void) | null;
  postMessage: (message: WorkerOutgoingMessage) => void;
};

workerSelf.onmessage = (event) => {
  const message = event.data;

  if (message.type !== "start") {
    return;
  }

  void runTask(message.taskId, message.file, message.options);
};

async function runTask(taskId: string, file: File, options: EnhancementOptions): Promise<void> {
  const startedAt = performance.now();

  try {
    postStatus(taskId, "loading", 3, "Загрузка файла");
    await yieldToEventLoop();

    postStatus(taskId, "decoding", 10, "Декодирование изображения в Web Worker");
    const decoded = await decodeImageFile(file);

    postStatus(taskId, "analyzing", 28, `Анализ изображения ${decoded.width} × ${decoded.height}`);
    const features = extractImageFeatures(decoded.imageData, decoded.width, decoded.height);
    await yieldToEventLoop();

    postStatus(taskId, "predicting", 42, "Подбор яркости, контрастности и насыщенности");
    const predictedParams = predictEnhancementParams(features);
    const { params, effectiveStrength } = applyEnhancementStrength(predictedParams, options);
    await yieldToEventLoop();

    postStatus(taskId, "enhancing", 50, `Применение коррекции со степенью ${effectiveStrength.toFixed(1)}×`);
    await applyEnhancement(decoded.imageData, params, {
      onProgress(progress) {
        postStatus(taskId, "enhancing", 50 + progress * 38, "Обработка пикселей");
      }
    });

    decoded.context.putImageData(decoded.imageData, 0, 0);
    await yieldToEventLoop();

    postStatus(taskId, "encoding", 92, "Сохранение результата");
    const encoded = await encodeImage(decoded.canvas, file.type);
    const processingTimeMs = performance.now() - startedAt;

    workerSelf.postMessage({
      type: "result",
      result: {
        taskId,
        blob: encoded.blob,
        outputType: encoded.outputType,
        fileName: file.name,
        width: decoded.width,
        height: decoded.height,
        features,
        predictedParams,
        params,
        effectiveStrength,
        processingTimeMs
      }
    });

    postStatus(taskId, "done", 100, "Изображение обработано");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    postStatus(taskId, "error", 100, message, message);
  }
}

function postStatus(
  taskId: string,
  status: TaskStatus,
  progress: number,
  message: string,
  error?: string
): void {
  workerSelf.postMessage({
    type: "status",
    event: {
      taskId,
      status,
      progress,
      message,
      updatedAt: Date.now(),
      error
    }
  });
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
