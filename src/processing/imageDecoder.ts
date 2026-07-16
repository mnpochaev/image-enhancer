import { MAX_IMAGE_PIXELS } from "../utils/taskTypes";

export interface DecodedImage {
  imageData: ImageData;
  canvas: OffscreenCanvas;
  context: OffscreenCanvasRenderingContext2D;
  width: number;
  height: number;
}

type HeicDecoder = (options: {
  blob: Blob;
  toType: string;
  quality?: number;
}) => Promise<Blob | Blob[]>;

export async function decodeImageFile(file: File): Promise<DecodedImage> {
  ensureWorkerDecodeSupport();

  let bitmap: ImageBitmap;
  try {
    bitmap = await createBitmap(file);
  } catch (nativeError) {
    if (!isHeicLikeFile(file)) {
      throw new Error(`Браузер не смог декодировать изображение. ${toErrorMessage(nativeError)}`);
    }

    const convertedBlob = await convertHeicToPng(file, nativeError);
    bitmap = await createBitmap(convertedBlob);
  }

  const { width, height } = bitmap;
  const pixels = width * height;

  if (pixels > MAX_IMAGE_PIXELS) {
    bitmap.close();
    throw new Error("Размер изображения превышает 15 Мп");
  }

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", {
    willReadFrequently: true
  });

  if (!context) {
    bitmap.close();
    throw new Error("В этом браузере недоступен 2D-контекст Canvas.");
  }

  context.drawImage(bitmap, 0, 0);
  bitmap.close();

  return {
    imageData: context.getImageData(0, 0, width, height),
    canvas,
    context,
    width,
    height
  };
}

async function createBitmap(blob: Blob): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("В этом браузере недоступен createImageBitmap.");
  }

  try {
    return await createImageBitmap(blob, {
      imageOrientation: "from-image"
    } as ImageBitmapOptions);
  } catch {
    return createImageBitmap(blob);
  }
}

async function convertHeicToPng(file: File, nativeError: unknown): Promise<Blob> {
  try {
    const dynamicImport = new Function("url", "return import(url)") as (
      url: string
    ) => Promise<{ default?: HeicDecoder } | HeicDecoder>;
    const module = await dynamicImport("https://esm.sh/heic2any@0.0.4?bundle");
    const decoder = typeof module === "function" ? module : module.default;

    if (typeof decoder !== "function") {
      throw new Error("Модуль HEIC не содержит функцию декодирования.");
    }

    const result = await decoder({
      blob: file,
      toType: "image/png",
      quality: 0.92
    });
    const blob = Array.isArray(result) ? result[0] : result;

    if (!(blob instanceof Blob)) {
      throw new Error("HEIC-декодер вернул некорректный результат.");
    }

    return blob;
  } catch (decoderError) {
    throw new Error(
      [
        "Браузер не поддерживает HEIC, а дополнительный декодер загрузить не удалось.",
        "Можно открыть файл в Safari с поддержкой HEIC или заранее преобразовать его в JPG/PNG.",
        `Ошибка браузерного декодера: ${toErrorMessage(nativeError)}`,
        `Ошибка дополнительного декодера: ${toErrorMessage(decoderError)}`
      ].join(" ")
    );
  }
}

function ensureWorkerDecodeSupport(): void {
  if (typeof OffscreenCanvas === "undefined") {
    throw new Error("OffscreenCanvas недоступен. Используйте современную версию Chrome, Firefox, Edge или Safari.");
  }

  if (typeof createImageBitmap !== "function") {
    throw new Error("В Web Worker этого браузера недоступен createImageBitmap.");
  }
}

function isHeicLikeFile(file: File): boolean {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return type === "image/heic" || type === "image/heif" || name.endsWith(".heic") || name.endsWith(".heif");
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
