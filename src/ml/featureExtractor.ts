import { ImageFeatures } from "../utils/taskTypes";

const MAX_FEATURE_SAMPLES = 500_000;

export function extractImageFeatures(imageData: ImageData, width: number, height: number): ImageFeatures {
  const { data } = imageData;
  const totalPixels = width * height;
  const sampleStep = Math.max(1, Math.floor(totalPixels / MAX_FEATURE_SAMPLES));

  let samples = 0;
  let brightnessSum = 0;
  let brightnessSquaredSum = 0;
  let saturationSum = 0;
  let minBrightness = 255;
  let maxBrightness = 0;
  let darkPixels = 0;
  let brightPixels = 0;

  for (let pixelIndex = 0; pixelIndex < totalPixels; pixelIndex += sampleStep) {
    const offset = pixelIndex * 4;
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];

    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    const channelMax = Math.max(r, g, b);
    const channelMin = Math.min(r, g, b);
    const saturation = channelMax === 0 ? 0 : (channelMax - channelMin) / channelMax;

    brightnessSum += luminance;
    brightnessSquaredSum += luminance * luminance;
    saturationSum += saturation;
    minBrightness = Math.min(minBrightness, luminance);
    maxBrightness = Math.max(maxBrightness, luminance);

    if (luminance < 55) {
      darkPixels += 1;
    }

    if (luminance > 205) {
      brightPixels += 1;
    }

    samples += 1;
  }

  const averageBrightness = brightnessSum / samples;
  const variance = Math.max(0, brightnessSquaredSum / samples - averageBrightness * averageBrightness);
  const contrastEstimate = clamp(Math.sqrt(variance) / 128, 0, 1);
  const dynamicRange = clamp((maxBrightness - minBrightness) / 255, 0, 1);

  return {
    averageBrightness: roundMetric(averageBrightness),
    minBrightness: roundMetric(minBrightness),
    maxBrightness: roundMetric(maxBrightness),
    contrastEstimate: roundMetric(contrastEstimate),
    averageSaturation: roundMetric(saturationSum / samples),
    darkPixelRatio: roundMetric(darkPixels / samples),
    brightPixelRatio: roundMetric(brightPixels / samples),
    dynamicRange: roundMetric(dynamicRange),
    width,
    height
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundMetric(value: number): number {
  return Math.round(value * 1000) / 1000;
}
