import { EnhancementParams } from "../utils/taskTypes";

export interface ImageProcessingOptions {
  chunkPixels?: number;
  onProgress?: (progress: number) => void;
}

export async function applyEnhancement(
  imageData: ImageData,
  params: EnhancementParams,
  options: ImageProcessingOptions = {}
): Promise<void> {
  const data = imageData.data;
  const totalPixels = imageData.width * imageData.height;
  const chunkPixels = options.chunkPixels ?? Math.max(20_000, Math.ceil(totalPixels / 90));

  for (let startPixel = 0; startPixel < totalPixels; startPixel += chunkPixels) {
    const endPixel = Math.min(startPixel + chunkPixels, totalPixels);

    for (let pixel = startPixel; pixel < endPixel; pixel += 1) {
      const offset = pixel * 4;

      let r = data[offset] * params.brightnessFactor;
      let g = data[offset + 1] * params.brightnessFactor;
      let b = data[offset + 2] * params.brightnessFactor;

      r = 128 + params.contrastFactor * (r - 128);
      g = 128 + params.contrastFactor * (g - 128);
      b = 128 + params.contrastFactor * (b - 128);

      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + params.saturationFactor * (r - gray);
      g = gray + params.saturationFactor * (g - gray);
      b = gray + params.saturationFactor * (b - gray);

      data[offset] = clampByte(r);
      data[offset + 1] = clampByte(g);
      data[offset + 2] = clampByte(b);
    }

    options.onProgress?.(endPixel / totalPixels);
    await yieldToEventLoop();
  }
}

function clampByte(value: number): number {
  if (value <= 0) {
    return 0;
  }

  if (value >= 255) {
    return 255;
  }

  return value;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
