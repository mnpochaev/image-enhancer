export interface BrowserSupportInfo {
  fileApi: boolean;
  webWorker: boolean;
  canvas: boolean;
  offscreenCanvas: boolean;
  createImageBitmap: boolean;
  performanceApi: boolean;
  nativeHeicPreviewLikely: boolean;
}

const SUPPORTED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "bmp", "heic", "heif"]);
const SUPPORTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/bmp",
  "image/x-ms-bmp",
  "image/heic",
  "image/heif"
]);

export function getBrowserSupportInfo(): BrowserSupportInfo {
  return {
    fileApi: typeof File !== "undefined" && typeof Blob !== "undefined",
    webWorker: typeof Worker !== "undefined",
    canvas: typeof HTMLCanvasElement !== "undefined",
    offscreenCanvas: typeof OffscreenCanvas !== "undefined",
    createImageBitmap: typeof createImageBitmap !== "undefined",
    performanceApi: typeof performance !== "undefined" && typeof performance.now === "function",
    nativeHeicPreviewLikely: isSafariLike()
  };
}

export function getFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot === -1) {
    return "";
  }

  return fileName.slice(lastDot + 1).toLowerCase();
}

export function isHeicFile(file: File): boolean {
  const type = file.type.toLowerCase();
  const extension = getFileExtension(file.name);
  return type === "image/heic" || type === "image/heif" || extension === "heic" || extension === "heif";
}

export function validateImageFile(file: File): { supported: boolean; message: string } {
  const extension = getFileExtension(file.name);
  const type = file.type.toLowerCase();

  if (SUPPORTED_MIME_TYPES.has(type) || SUPPORTED_EXTENSIONS.has(extension)) {
    return {
      supported: true,
      message: "Формат изображения поддерживается"
    };
  }

  return {
    supported: false,
    message: "Формат не поддерживается. Выберите JPG, PNG, BMP, HEIC или HEIF."
  };
}

export async function readImageResolution(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      const resolution = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return resolution;
    } catch {
      // Если не получилось, ниже пробуем загрузить через обычный Image.
    }
  }

  if (typeof Image === "undefined" || isHeicFile(file)) {
    return null;
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        width: image.naturalWidth,
        height: image.naturalHeight
      });
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };

    image.src = url;
  });
}

function isSafariLike(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }

  const userAgent = navigator.userAgent;
  return /Safari/i.test(userAgent) && !/Chrome|Chromium|Edg/i.test(userAgent);
}
