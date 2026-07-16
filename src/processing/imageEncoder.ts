export interface EncodedImage {
  blob: Blob;
  outputType: string;
}

export async function encodeImage(canvas: OffscreenCanvas, sourceType: string): Promise<EncodedImage> {
  const outputType = sourceType === "image/png" ? "image/png" : "image/jpeg";
  const options: ImageEncodeOptions = {
    type: outputType,
    quality: outputType === "image/jpeg" ? 0.92 : undefined
  };

  const blob = await canvas.convertToBlob(options);

  if (!blob || blob.size === 0) {
    throw new Error("Не удалось сохранить обработанное изображение.");
  }

  return {
    blob,
    outputType: blob.type || outputType
  };
}
