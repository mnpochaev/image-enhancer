import {
  DEFAULT_ENHANCEMENT_OPTIONS,
  EnhancementOptions,
  EnhancementParams,
  ImageFeatures
} from "../utils/taskTypes";

// Небольшая MLP-подобная модель, которая работает прямо в браузере.
// На вход она получает статистику изображения, а на выходе даёт три коэффициента.
// Веса подобраны вручную, обучения на датасете в этом проекте нет.

type NormalizedFeatures = {
  averageBrightness: number;
  minBrightness: number;
  maxBrightness: number;
  contrastEstimate: number;
  averageSaturation: number;
  darkPixelRatio: number;
  brightPixelRatio: number;
  dynamicRange: number;
};

type DerivedFeatures = {
  underExposureScore: number;
  overExposureScore: number;
  lowContrastScore: number;
  lowSaturationScore: number;
  highSaturationScore: number;
  shadowClippingRisk: number;
  highlightClippingRisk: number;
  flatImageScore: number;
  normalImageScore: number;
  colorBoostNeed: number;
};

type ModelVector = NormalizedFeatures & DerivedFeatures;
type ModelInputKey = keyof ModelVector;

const MODEL_INPUT_KEYS: ModelInputKey[] = [
  "averageBrightness",
  "minBrightness",
  "maxBrightness",
  "contrastEstimate",
  "averageSaturation",
  "darkPixelRatio",
  "brightPixelRatio",
  "dynamicRange",
  "underExposureScore",
  "overExposureScore",
  "lowContrastScore",
  "lowSaturationScore",
  "highSaturationScore",
  "shadowClippingRisk",
  "highlightClippingRisk",
  "flatImageScore",
  "normalImageScore",
  "colorBoostNeed"
];

// Схема модели: 18 входов, 10 нейронов скрытого слоя и 3 выхода.
// После MLP коэффициенты дополнительно ограничиваются с учётом пересветов и теней.
const HIDDEN_WEIGHTS: number[][] = [
  [-0.15, 0, 0, 0, 0, 0.25, -0.25, -0.05, 0.9, -0.2, 0.05, 0, 0, 0.2, -0.35, 0.05, -0.1, 0],
  [0.15, 0, 0.1, 0, 0, -0.1, 0.25, 0.05, -0.2, 0.85, 0, 0, 0, -0.1, 0.35, 0.05, -0.1, 0],
  [0, 0, 0, -0.2, 0, 0, 0, -0.2, 0, 0, 0.55, 0, 0, 0, 0, 0.8, -0.15, 0.05],
  [0, 0, 0, 0, -0.25, 0, 0, 0, 0.05, -0.05, 0.05, 0.55, -0.35, 0, 0, 0.15, -0.1, 0.75],
  [0, 0, 0, 0, 0, 0.05, 0, 0, 0.65, 0, 0.15, 0, 0, 0.15, -0.1, 0.65, -0.2, 0],
  [0.05, 0, 0.05, 0, 0, 0, 0.05, 0, 0, 0.65, 0.15, 0, 0, -0.1, 0.15, 0.7, -0.2, 0],
  [0, 0, 0, 0, -0.1, 0, 0, 0, 0, 0, 0.1, 0.5, -0.25, 0, 0, 0.35, -0.15, 0.55],
  [0, 0, 0, 0.05, 0, 0.35, 0.35, 0.1, 0, 0, -0.1, 0, 0, 0.25, 0.3, -0.15, -0.1, 0],
  [0.05, 0, 0, 0.15, 0.1, -0.05, -0.05, 0.15, -0.25, -0.25, -0.2, -0.15, -0.15, -0.15, -0.15, -0.2, 0.9, -0.1],
  [0, 0, 0, 0.05, 0.2, 0, 0, 0.25, -0.05, 0, -0.1, -0.2, 0.8, -0.05, -0.05, -0.1, 0.1, -0.25]
];

const HIDDEN_BIASES: number[] = [-0.12, -0.18, -0.18, -0.15, -0.62, -0.62, -0.5, -0.38, -0.35, -0.3];

const OUTPUT_WEIGHTS: number[][] = [
  [0.18, -0.12, 0.01, 0, 0.05, -0.03, 0, -0.05, 0, 0],
  [0.03, 0.03, 0.18, 0.01, 0.04, 0.04, 0.02, -0.09, 0, -0.04],
  [0.025, -0.01, 0.025, 0.2, 0.02, 0, 0.08, -0.03, 0.005, -0.08]
];

const OUTPUT_BIASES: number[] = [0.003, 0.008, 0.008];
const DEMO_BOOST_MULTIPLIER = 1.4;

const PREDICTION_LIMITS: Record<keyof EnhancementParams, { min: number; max: number }> = {
  brightnessFactor: { min: 0.82, max: 1.45 },
  contrastFactor: { min: 0.9, max: 1.45 },
  saturationFactor: { min: 0.9, max: 1.55 }
};

const FINAL_FACTOR_LIMITS: Record<keyof EnhancementParams, { min: number; max: number }> = {
  brightnessFactor: { min: 0.82, max: 1.45 },
  contrastFactor: { min: 0.9, max: 1.45 },
  saturationFactor: { min: 0.9, max: 1.55 }
};

export function predictEnhancementParams(features: ImageFeatures): EnhancementParams {
  const normalizedFeatures = normalizeFeatures(features);
  const derivedFeatures = deriveFeatures(normalizedFeatures);
  const inputVector = toInputVector(normalizedFeatures, derivedFeatures);
  const hiddenActivations = runHiddenLayer(inputVector);
  const baseParams = toBaseParams(runOutputLayer(hiddenActivations));

  return calibratePrediction(baseParams, normalizedFeatures, derivedFeatures);
}

export function applyEnhancementStrength(
  predictedParams: EnhancementParams,
  options: EnhancementOptions = DEFAULT_ENHANCEMENT_OPTIONS
): { params: EnhancementParams; effectiveStrength: number } {
  const baseStrength = clamp(options.strength, 0, 2);
  const effectiveStrength = roundFactor(baseStrength * (options.demoBoost ? DEMO_BOOST_MULTIPLIER : 1));
  const strengthenedParams: EnhancementParams = {
    brightnessFactor: applyFactorStrength("brightnessFactor", predictedParams.brightnessFactor, effectiveStrength),
    contrastFactor: applyFactorStrength("contrastFactor", predictedParams.contrastFactor, effectiveStrength),
    saturationFactor: applyFactorStrength("saturationFactor", predictedParams.saturationFactor, effectiveStrength)
  };

  return {
    effectiveStrength,
    params: stabilizeStrengthenedParams(strengthenedParams)
  };
}

function normalizeFeatures(features: ImageFeatures): NormalizedFeatures {
  return {
    averageBrightness: clamp(features.averageBrightness / 255, 0, 1),
    minBrightness: clamp(features.minBrightness / 255, 0, 1),
    maxBrightness: clamp(features.maxBrightness / 255, 0, 1),
    contrastEstimate: clamp(features.contrastEstimate, 0, 1),
    averageSaturation: clamp(features.averageSaturation, 0, 1),
    darkPixelRatio: clamp(features.darkPixelRatio, 0, 1),
    brightPixelRatio: clamp(features.brightPixelRatio, 0, 1),
    dynamicRange: clamp(features.dynamicRange, 0, 1)
  };
}

function deriveFeatures(features: NormalizedFeatures): DerivedFeatures {
  const darkAverage = 1 - smoothstep(0.22, 0.5, features.averageBrightness);
  const darkArea = smoothstep(0.12, 0.58, features.darkPixelRatio);
  const lowHighlightPresence = 1 - smoothstep(0.08, 0.32, features.brightPixelRatio);
  const underExposureScore = clamp((0.68 * darkAverage + 0.32 * darkArea) * lowHighlightPresence, 0, 1);

  const brightAverage = smoothstep(0.68, 0.9, features.averageBrightness);
  const brightArea = smoothstep(0.1, 0.48, features.brightPixelRatio);
  const brightAverageContext = smoothstep(0.52, 0.7, features.averageBrightness);
  const overExposureScore = clamp(0.7 * brightAverage + 0.3 * brightArea * brightAverageContext, 0, 1);

  const contrastDeficit = 1 - smoothstep(0.16, 0.48, features.contrastEstimate);
  const rangeDeficit = 1 - smoothstep(0.28, 0.68, features.dynamicRange);
  const lowContrastScore = clamp(0.62 * contrastDeficit + 0.38 * rangeDeficit, 0, 1);
  const lowSaturationScore = 1 - smoothstep(0.12, 0.42, features.averageSaturation);
  const highSaturationScore = smoothstep(0.58, 0.75, features.averageSaturation);

  const shadowClippingRisk = clamp(
    0.68 * smoothstep(0.25, 0.65, features.darkPixelRatio) +
      0.22 * underExposureScore +
      0.1 * (1 - smoothstep(0.08, 0.3, features.minBrightness)),
    0,
    1
  );
  const highlightClippingRisk = clamp(
    0.58 * smoothstep(0.18, 0.5, features.brightPixelRatio) +
      0.27 * overExposureScore +
      0.15 * smoothstep(0.9, 1, features.maxBrightness),
    0,
    1
  );

  const flatImageScore = clamp(
    0.58 * lowContrastScore + 0.42 * Math.sqrt(contrastDeficit * rangeDeficit),
    0,
    1
  );
  const colorBoostNeed = clamp(
    lowSaturationScore *
      (0.88 + 0.12 * flatImageScore) *
      (1 - 0.55 * highSaturationScore) *
      (1 - 0.3 * overExposureScore),
    0,
    1
  );

  const brightnessQuality = 1 - smoothstep(0.13, 0.28, Math.abs(features.averageBrightness - 0.53));
  const contrastQuality =
    smoothstep(0.27, 0.42, features.contrastEstimate) *
    (1 - smoothstep(0.68, 0.82, features.contrastEstimate));
  const saturationQuality =
    smoothstep(0.18, 0.32, features.averageSaturation) *
    (1 - smoothstep(0.62, 0.76, features.averageSaturation));
  const rangeQuality = smoothstep(0.45, 0.7, features.dynamicRange);
  const clippingSafety = 1 - Math.max(shadowClippingRisk, highlightClippingRisk);
  const qualityAverage =
    0.3 * brightnessQuality +
    0.25 * contrastQuality +
    0.15 * saturationQuality +
    0.15 * rangeQuality +
    0.15 * clippingSafety;
  const problemSeverity = Math.max(
    underExposureScore,
    overExposureScore,
    flatImageScore,
    lowSaturationScore * 0.8,
    highSaturationScore * 0.7
  );
  const normalImageScore = clamp(qualityAverage * (1 - 0.85 * problemSeverity), 0, 1);

  return {
    underExposureScore,
    overExposureScore,
    lowContrastScore,
    lowSaturationScore,
    highSaturationScore,
    shadowClippingRisk,
    highlightClippingRisk,
    flatImageScore,
    normalImageScore,
    colorBoostNeed
  };
}

function calibratePrediction(
  baseParams: EnhancementParams,
  features: NormalizedFeatures,
  scores: DerivedFeatures
): EnhancementParams {
  const darkFlatInteraction = scores.underExposureScore * scores.flatImageScore;
  const brightFlatInteraction = scores.overExposureScore * scores.flatImageScore;
  const paleFlatInteraction = scores.colorBoostNeed * scores.flatImageScore;
  const boundaryHeavyScore = Math.sqrt(
    smoothstep(0.18, 0.42, features.darkPixelRatio) *
      smoothstep(0.14, 0.32, features.brightPixelRatio)
  );
  const highDynamicRangeScore = smoothstep(0.72, 0.9, features.dynamicRange);

  const safeExposureHeadroom = 1 - 0.78 * scores.highlightClippingRisk;
  const brightnessLift =
    (0.26 * scores.underExposureScore +
      0.025 * darkFlatInteraction +
      0.015 * scores.flatImageScore * (1 - scores.overExposureScore)) *
    safeExposureHeadroom;
  let brightnessFactor =
    1 +
    0.28 * (baseParams.brightnessFactor - 1) +
    brightnessLift -
    0.075 * scores.overExposureScore -
    0.015 * brightFlatInteraction -
    0.025 * boundaryHeavyScore;

  const shadowDetailProtection =
    1 - scores.underExposureScore * (1 - 0.65 * scores.flatImageScore);
  const contrastProtection =
    (1 - 0.68 * highDynamicRangeScore) *
    (1 - 0.55 * boundaryHeavyScore) *
    shadowDetailProtection;
  const contrastLift =
    (0.265 * scores.flatImageScore +
      0.035 * scores.underExposureScore +
      0.03 * darkFlatInteraction +
      0.025 * brightFlatInteraction +
      0.025 * paleFlatInteraction) *
    contrastProtection;
  let contrastFactor = 1 + 0.35 * (baseParams.contrastFactor - 1) + contrastLift;

  const contrastBoostScore = smoothstep(0.18, 0.38, Math.max(0, contrastFactor - 1));
  const colorProtection =
    (1 - 0.45 * darkFlatInteraction) *
    (1 - 0.6 * scores.underExposureScore * (1 - 0.5 * scores.flatImageScore)) *
    (1 - 0.55 * contrastBoostScore) *
    (1 - 0.35 * scores.overExposureScore) *
    (1 - 0.65 * scores.highSaturationScore);
  const saturationLift =
    (0.28 * scores.colorBoostNeed +
      0.035 * scores.flatImageScore +
      0.025 * scores.underExposureScore +
      0.03 * paleFlatInteraction) *
    colorProtection;
  let saturationFactor =
    1 +
    0.35 * (baseParams.saturationFactor - 1) +
    saturationLift -
    0.025 * scores.highSaturationScore;

  const normalPull = 0.8 * scores.normalImageScore;
  brightnessFactor = blend(brightnessFactor, 1, normalPull);
  contrastFactor = blend(contrastFactor, 1, normalPull);
  saturationFactor = blend(saturationFactor, 1, normalPull);

  return applyPredictionSafety(
    { brightnessFactor, contrastFactor, saturationFactor },
    features,
    scores,
    boundaryHeavyScore
  );
}

function applyPredictionSafety(
  params: EnhancementParams,
  features: NormalizedFeatures,
  scores: DerivedFeatures,
  boundaryHeavyScore: number
): EnhancementParams {
  const brightPixelCap = blend(1.45, 1.007, smoothstep(0.18, 0.25, features.brightPixelRatio));
  const overExposureCap = blend(1.45, 0.995, smoothstep(0.55, 0.85, scores.overExposureScore));
  const protectedDarkScore =
    smoothstep(0.45, 0.58, features.darkPixelRatio) *
    (1 - scores.highlightClippingRisk);
  const protectedDarkFloor = blend(0.82, 1.13, protectedDarkScore);
  let brightnessFactor = Math.max(params.brightnessFactor, protectedDarkFloor);
  brightnessFactor = Math.min(brightnessFactor, brightPixelCap, overExposureCap);

  const highRangeCap = blend(1.45, 1.12, smoothstep(0.68, 0.78, features.dynamicRange));
  const boundaryContrastCap = blend(1.45, 1.08, boundaryHeavyScore);
  const severeFlatCap = blend(1.45, 1.35, smoothstep(0.8, 1, scores.flatImageScore));
  let contrastFactor = Math.min(params.contrastFactor, highRangeCap, boundaryContrastCap, severeFlatCap);

  const brightnessContrastCap = blend(
    1.45,
    1.2,
    smoothstep(0.18, 0.28, Math.max(0, brightnessFactor - 1))
  );
  contrastFactor = Math.min(contrastFactor, brightnessContrastCap);

  const contrastBrightnessCap = blend(
    1.45,
    1.28,
    smoothstep(0.28, 0.4, Math.max(0, contrastFactor - 1))
  );
  brightnessFactor = Math.min(brightnessFactor, contrastBrightnessCap);

  const highSaturationCap = blend(1.55, 1.04, smoothstep(0.55, 0.66, features.averageSaturation));
  const contrastSaturationCap = blend(
    1.55,
    1.28,
    smoothstep(0.25, 0.4, Math.max(0, contrastFactor - 1))
  );
  const saturationFactor = Math.min(params.saturationFactor, highSaturationCap, contrastSaturationCap);

  return {
    brightnessFactor: roundFactor(
      clamp(brightnessFactor, PREDICTION_LIMITS.brightnessFactor.min, PREDICTION_LIMITS.brightnessFactor.max)
    ),
    contrastFactor: roundFactor(
      clamp(contrastFactor, PREDICTION_LIMITS.contrastFactor.min, PREDICTION_LIMITS.contrastFactor.max)
    ),
    saturationFactor: roundFactor(
      clamp(saturationFactor, PREDICTION_LIMITS.saturationFactor.min, PREDICTION_LIMITS.saturationFactor.max)
    )
  };
}

function stabilizeStrengthenedParams(params: EnhancementParams): EnhancementParams {
  let brightnessFactor = Math.max(params.brightnessFactor, 0.86);
  let contrastFactor = params.contrastFactor;

  const brightnessDrivenContrastCap = blend(
    1.45,
    1.12,
    smoothstep(0.27, 0.43, Math.max(0, brightnessFactor - 1))
  );
  contrastFactor = Math.min(contrastFactor, brightnessDrivenContrastCap);

  const contrastDrivenBrightnessCap = blend(
    1.45,
    1.32,
    smoothstep(0.3, 0.45, Math.max(0, contrastFactor - 1))
  );
  brightnessFactor = Math.min(brightnessFactor, contrastDrivenBrightnessCap);

  const strengthenedContrastScore = smoothstep(0.2, 0.36, Math.max(0, contrastFactor - 1));
  const contrastSaturationCap = blend(1.55, 1.3, strengthenedContrastScore);
  const strengthenedBrightnessScore = smoothstep(0.25, 0.42, Math.max(0, brightnessFactor - 1));
  const brightnessSaturationCap = blend(1.55, 1.34, strengthenedBrightnessScore);
  const saturationCap = Math.min(contrastSaturationCap, brightnessSaturationCap);

  return {
    brightnessFactor: roundFactor(
      clamp(brightnessFactor, FINAL_FACTOR_LIMITS.brightnessFactor.min, FINAL_FACTOR_LIMITS.brightnessFactor.max)
    ),
    contrastFactor: roundFactor(
      clamp(contrastFactor, FINAL_FACTOR_LIMITS.contrastFactor.min, FINAL_FACTOR_LIMITS.contrastFactor.max)
    ),
    saturationFactor: roundFactor(
      clamp(params.saturationFactor, FINAL_FACTOR_LIMITS.saturationFactor.min, saturationCap)
    )
  };
}

function toInputVector(normalizedFeatures: NormalizedFeatures, derivedFeatures: DerivedFeatures): number[] {
  const modelVector: ModelVector = {
    ...normalizedFeatures,
    ...derivedFeatures
  };

  return MODEL_INPUT_KEYS.map((key) => modelVector[key]);
}

function runHiddenLayer(inputVector: number[]): number[] {
  return HIDDEN_WEIGHTS.map((weights, neuronIndex) => relu(dot(weights, inputVector) + HIDDEN_BIASES[neuronIndex]));
}

function runOutputLayer(hiddenActivations: number[]): number[] {
  return OUTPUT_WEIGHTS.map((weights, outputIndex) => dot(weights, hiddenActivations) + OUTPUT_BIASES[outputIndex]);
}

function toBaseParams(outputDeltas: number[]): EnhancementParams {
  return {
    brightnessFactor: toFactor(outputDeltas[0], PREDICTION_LIMITS.brightnessFactor),
    contrastFactor: toFactor(outputDeltas[1], PREDICTION_LIMITS.contrastFactor),
    saturationFactor: toFactor(outputDeltas[2], PREDICTION_LIMITS.saturationFactor)
  };
}

function dot(weights: number[], values: number[]): number {
  return weights.reduce((sum, weight, index) => sum + weight * values[index], 0);
}

function relu(value: number): number {
  return Math.max(0, value);
}

function toFactor(delta: number, limits: { min: number; max: number }): number {
  return roundFactor(clamp(1 + delta, limits.min, limits.max));
}

function applyFactorStrength(key: keyof EnhancementParams, predictedFactor: number, strength: number): number {
  const limits = FINAL_FACTOR_LIMITS[key];
  const finalFactor = 1 + (predictedFactor - 1) * strength;
  return roundFactor(clamp(finalFactor, limits.min, limits.max));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const position = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return position * position * (3 - 2 * position);
}

function blend(from: number, to: number, amount: number): number {
  return from + (to - from) * clamp(amount, 0, 1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundFactor(value: number): number {
  return Math.round(value * 1000) / 1000;
}
