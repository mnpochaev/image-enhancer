import "./style.css";
import { imageEnhancer } from "./api/imageEnhancer";
import {
  MAX_IMAGE_PIXELS,
  EnhancementOptions,
  EnhancementParams,
  TaskResult,
  TaskStatus,
  TaskStatusEvent
} from "./utils/taskTypes";
import {
  getBrowserSupportInfo,
  isHeicFile,
  readImageResolution,
  validateImageFile
} from "./utils/browserSupport";
import { formatDuration, formatFileSize, formatMegapixels } from "./utils/performance";

interface AppState {
  selectedFile: File | null;
  sourceUrl: string | null;
  resultUrl: string | null;
  currentTaskId: string | null;
  currentResult: TaskResult | null;
  resolution: { width: number; height: number } | null;
}

const state: AppState = {
  selectedFile: null,
  sourceUrl: null,
  resultUrl: null,
  currentTaskId: null,
  currentResult: null,
  resolution: null
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  queued: "В очереди",
  loading: "Загрузка",
  decoding: "Декодирование",
  analyzing: "Анализ",
  predicting: "Подбор параметров",
  enhancing: "Обработка",
  encoding: "Сохранение",
  done: "Готово",
  cancelled: "Отменено",
  error: "Ошибка"
};

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("Не найден корневой элемент приложения.");
}

app.innerHTML = `
  <header class="app-header">
    <div class="header-copy">
      <p class="eyebrow">VK Education Practice</p>
      <h1>Browser Image Enhancer</h1>
      <p class="lead">Улучшение яркости, контрастности и насыщенности изображения прямо в браузере.</p>
    </div>
    <div class="header-status" id="browserSupportSummary"></div>
  </header>

  <main class="app-layout">
    <section class="workspace-panel" aria-label="Обработка изображения">
      <div class="upload-zone" id="dropZone" tabindex="0">
        <input
          id="fileInput"
          class="file-input"
          type="file"
          accept="image/jpeg,image/png,image/bmp,image/heic,image/heif,.jpg,.jpeg,.png,.bmp,.heic,.heif"
        />
        <div class="upload-copy">
          <strong>Перетащите изображение сюда</strong>
          <span>JPG, PNG, BMP или HEIC, до 15 Мп</span>
        </div>
        <button class="secondary-button" id="chooseFileButton" type="button">Выбрать файл</button>
      </div>

      <div class="file-strip" aria-label="Информация о выбранном файле">
        <div>
          <span class="meta-label">Файл</span>
          <strong id="fileName">Файл не выбран</strong>
        </div>
        <div>
          <span class="meta-label">Размер</span>
          <strong id="fileSize">-</strong>
        </div>
        <div>
          <span class="meta-label">Формат</span>
          <strong id="fileFormat">-</strong>
        </div>
        <div>
          <span class="meta-label">Разрешение</span>
          <strong id="fileResolution">-</strong>
        </div>
      </div>

      <div class="enhancement-controls" aria-label="Настройки улучшения">
        <p class="control-explanation">ML-модель подбирает параметры коррекции. Степень улучшения определяет, насколько заметно они будут применены.</p>
        <div class="control-row">
          <label class="range-label" for="strengthInput">
            <span>Степень улучшения</span>
            <output id="strengthValue" for="strengthInput">1.0×</output>
          </label>
          <input id="strengthInput" class="range-input" type="range" min="0" max="2" step="0.1" value="1" />
        </div>
        <label class="checkbox-control" for="demoBoostInput">
          <input id="demoBoostInput" type="checkbox" />
          <span>
            <strong>Усиление для демонстрации</strong>
            <small>Делает разницу между исходником и результатом заметнее.</small>
          </span>
        </label>
      </div>

      <div class="action-row">
        <button class="primary-button" id="enhanceButton" type="button" disabled>Улучшить изображение</button>
        <button class="danger-button" id="cancelButton" type="button" disabled>Отменить</button>
        <button class="secondary-button" id="downloadButton" type="button" disabled>Скачать результат</button>
      </div>

      <div class="status-area" aria-live="polite">
        <div class="status-head">
          <span id="statusLabel">Ожидание</span>
          <span id="progressValue">0%</span>
        </div>
        <div class="progress-track" aria-label="Ход обработки">
          <div class="progress-fill" id="progressFill"></div>
        </div>
        <p class="status-message" id="statusMessage">Выберите изображение, чтобы начать.</p>
        <p class="error-message" id="errorMessage" hidden></p>
      </div>

      <div class="comparison-grid">
        <figure class="image-frame">
          <figcaption>До</figcaption>
          <div class="image-canvas">
            <img id="sourceImage" alt="Исходное изображение" hidden />
            <span id="sourcePlaceholder">Здесь появится исходное изображение</span>
          </div>
        </figure>
        <figure class="image-frame">
          <figcaption>После</figcaption>
          <div class="image-canvas">
            <img id="resultImage" alt="Улучшенное изображение" hidden />
            <span id="resultPlaceholder">Здесь появится результат</span>
          </div>
        </figure>
      </div>
    </section>

    <aside class="inspector-panel" aria-label="Подробности обработки">
      <section class="inspector-section">
        <div class="section-heading">
          <h2>Итоговые параметры модели</h2>
          <span id="processingTime">0 мс</span>
        </div>
        <dl class="param-list">
          <div>
            <dt>Яркость (brightnessFactor)</dt>
            <dd id="brightnessFactor">-</dd>
          </div>
          <div>
            <dt>Контрастность (contrastFactor)</dt>
            <dd id="contrastFactor">-</dd>
          </div>
          <div>
            <dt>Насыщенность (saturationFactor)</dt>
            <dd id="saturationFactor">-</dd>
          </div>
        </dl>
      </section>

      <section class="inspector-section">
        <div class="section-heading">
          <h2>Демонстрация API</h2>
        </div>
        <dl class="api-demo">
          <div>
            <dt>Задача (taskId)</dt>
            <dd id="apiTaskId">-</dd>
          </div>
          <div>
            <dt>Статус</dt>
            <dd id="apiStatus">Ожидание</dd>
          </div>
          <div>
            <dt>Прогресс</dt>
            <dd id="apiProgress">0%</dd>
          </div>
        </dl>
      </section>

    </aside>
  </main>
`;

const elements = {
  browserSupportSummary: byId<HTMLDivElement>("browserSupportSummary"),
  dropZone: byId<HTMLDivElement>("dropZone"),
  fileInput: byId<HTMLInputElement>("fileInput"),
  chooseFileButton: byId<HTMLButtonElement>("chooseFileButton"),
  fileName: byId<HTMLElement>("fileName"),
  fileSize: byId<HTMLElement>("fileSize"),
  fileFormat: byId<HTMLElement>("fileFormat"),
  fileResolution: byId<HTMLElement>("fileResolution"),
  strengthInput: byId<HTMLInputElement>("strengthInput"),
  strengthValue: byId<HTMLOutputElement>("strengthValue"),
  demoBoostInput: byId<HTMLInputElement>("demoBoostInput"),
  enhanceButton: byId<HTMLButtonElement>("enhanceButton"),
  cancelButton: byId<HTMLButtonElement>("cancelButton"),
  downloadButton: byId<HTMLButtonElement>("downloadButton"),
  statusLabel: byId<HTMLElement>("statusLabel"),
  progressValue: byId<HTMLElement>("progressValue"),
  progressFill: byId<HTMLDivElement>("progressFill"),
  statusMessage: byId<HTMLElement>("statusMessage"),
  errorMessage: byId<HTMLElement>("errorMessage"),
  sourceImage: byId<HTMLImageElement>("sourceImage"),
  sourcePlaceholder: byId<HTMLElement>("sourcePlaceholder"),
  resultImage: byId<HTMLImageElement>("resultImage"),
  resultPlaceholder: byId<HTMLElement>("resultPlaceholder"),
  processingTime: byId<HTMLElement>("processingTime"),
  brightnessFactor: byId<HTMLElement>("brightnessFactor"),
  contrastFactor: byId<HTMLElement>("contrastFactor"),
  saturationFactor: byId<HTMLElement>("saturationFactor"),
  apiTaskId: byId<HTMLElement>("apiTaskId"),
  apiStatus: byId<HTMLElement>("apiStatus"),
  apiProgress: byId<HTMLElement>("apiProgress")
};

renderBrowserSupport();
renderStrengthValue();

imageEnhancer.onStatusChange((event) => {
  if (event.taskId !== state.currentTaskId) {
    return;
  }

  renderStatus(event);
  renderApiDemo(event);

  if (event.status === "done") {
    const result = imageEnhancer.getResult(event.taskId);
    if (result) {
      showResult(result);
    }
    setBusy(false);
  }

  if (event.status === "cancelled") {
    clearResult();
    setBusy(false);
  }

  if (event.status === "error") {
    showError(event.message);
    setBusy(false);
  }
});

elements.chooseFileButton.addEventListener("click", () => {
  elements.fileInput.click();
});

elements.fileInput.addEventListener("change", () => {
  const file = elements.fileInput.files?.[0];
  if (file) {
    void handleFile(file);
  }
});

elements.dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  elements.dropZone.classList.add("is-dragging");
});

elements.dropZone.addEventListener("dragleave", () => {
  elements.dropZone.classList.remove("is-dragging");
});

elements.dropZone.addEventListener("drop", (event) => {
  event.preventDefault();
  elements.dropZone.classList.remove("is-dragging");

  const file = event.dataTransfer?.files?.[0];
  if (file) {
    void handleFile(file);
  }
});

elements.dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    elements.fileInput.click();
  }
});

elements.enhanceButton.addEventListener("click", () => {
  startEnhancement();
});

elements.cancelButton.addEventListener("click", () => {
  if (!state.currentTaskId) {
    return;
  }

  const response = imageEnhancer.cancelTask(state.currentTaskId);
  if (!response.success) {
    showError(response.message);
  }
});

elements.downloadButton.addEventListener("click", () => {
  if (!state.resultUrl || !state.currentResult) {
    return;
  }

  const link = document.createElement("a");
  link.href = state.resultUrl;
  link.download = buildDownloadName(state.currentResult.fileName, state.currentResult.outputType);
  link.click();
});

elements.strengthInput.addEventListener("input", () => {
  renderStrengthValue();
});

async function handleFile(file: File): Promise<void> {
  revokeCurrentUrls();
  resetResultView();
  clearError();

  state.selectedFile = file;
  state.currentTaskId = null;
  state.currentResult = null;
  state.resolution = null;
  state.sourceUrl = URL.createObjectURL(file);

  elements.sourceImage.src = state.sourceUrl;
  elements.sourceImage.hidden = false;
  elements.sourcePlaceholder.hidden = true;
  elements.sourceImage.onerror = () => {
    elements.sourceImage.hidden = true;
    elements.sourcePlaceholder.hidden = false;
    elements.sourcePlaceholder.textContent = isHeicFile(file)
      ? "Предпросмотр HEIC зависит от поддержки браузера"
      : "Предпросмотр недоступен";
  };

  elements.fileName.textContent = file.name || "Изображение без названия";
  elements.fileSize.textContent = formatFileSize(file.size);
  elements.fileFormat.textContent = file.type || file.name.split(".").pop()?.toUpperCase() || "Неизвестно";
  elements.fileResolution.textContent = "Чтение...";

  const validation = validateImageFile(file);
  if (!validation.supported) {
    elements.fileResolution.textContent = "-";
    elements.enhanceButton.disabled = true;
    showError(validation.message);
    return;
  }

  const resolution = await readImageResolution(file);
  state.resolution = resolution;

  if (resolution) {
    const pixels = resolution.width * resolution.height;
    elements.fileResolution.textContent = `${resolution.width} × ${resolution.height} (${formatMegapixels(
      resolution.width,
      resolution.height
    )})`;

    if (pixels > MAX_IMAGE_PIXELS) {
      elements.enhanceButton.disabled = true;
      showError("Размер изображения превышает 15 Мп");
      return;
    }
  } else {
    elements.fileResolution.textContent = isHeicFile(file) ? "Будет проверено при обработке" : "Неизвестно";
  }

  elements.enhanceButton.disabled = false;
  elements.cancelButton.disabled = true;
  elements.downloadButton.disabled = true;
  renderIdleStatus("Можно запускать обработку");
  renderApiDemo(null);
}

function startEnhancement(): void {
  if (!state.selectedFile) {
    return;
  }

  clearError();
  clearResult();
  resetParameters();
  setBusy(true);

  const taskId = imageEnhancer.createTask(state.selectedFile, getEnhancementOptions());
  state.currentTaskId = taskId;
  const status = imageEnhancer.getTaskStatus(taskId);
  renderApiDemo(status);

  if (status) {
    renderStatus(status);
  }
}

function showResult(result: TaskResult): void {
  if (state.resultUrl) {
    URL.revokeObjectURL(state.resultUrl);
  }

  state.currentResult = result;
  state.resultUrl = URL.createObjectURL(result.blob);
  elements.resultImage.src = state.resultUrl;
  elements.resultImage.hidden = false;
  elements.resultPlaceholder.hidden = true;
  elements.processingTime.textContent = formatDuration(result.processingTimeMs);
  renderParams(result.params);
  elements.downloadButton.disabled = false;
}

function renderStatus(event: TaskStatusEvent): void {
  elements.statusLabel.textContent = STATUS_LABELS[event.status];
  elements.progressValue.textContent = `${event.progress}%`;
  elements.progressFill.style.width = `${event.progress}%`;
  elements.statusMessage.textContent = event.message;
}

function renderIdleStatus(message: string): void {
  elements.statusLabel.textContent = "Ожидание";
  elements.progressValue.textContent = "0%";
  elements.progressFill.style.width = "0%";
  elements.statusMessage.textContent = message;
}

function renderApiDemo(event: TaskStatusEvent | null): void {
  elements.apiTaskId.textContent = event?.taskId ?? "-";
  elements.apiStatus.textContent = event ? STATUS_LABELS[event.status] : "Ожидание";
  elements.apiProgress.textContent = event ? `${event.progress}%` : "0%";
}

function getEnhancementOptions(): EnhancementOptions {
  return {
    strength: Number(elements.strengthInput.value),
    demoBoost: elements.demoBoostInput.checked
  };
}

function renderStrengthValue(): void {
  elements.strengthValue.textContent = `${Number(elements.strengthInput.value).toFixed(1)}×`;
}

function renderParams(params: EnhancementParams): void {
  elements.brightnessFactor.textContent = params.brightnessFactor.toFixed(3);
  elements.contrastFactor.textContent = params.contrastFactor.toFixed(3);
  elements.saturationFactor.textContent = params.saturationFactor.toFixed(3);
}

function resetParameters(): void {
  elements.processingTime.textContent = "0 мс";
  elements.brightnessFactor.textContent = "-";
  elements.contrastFactor.textContent = "-";
  elements.saturationFactor.textContent = "-";
}

function setBusy(isBusy: boolean): void {
  elements.strengthInput.disabled = isBusy;
  elements.demoBoostInput.disabled = isBusy;
  elements.enhanceButton.disabled = isBusy || !state.selectedFile;
  elements.cancelButton.disabled = !isBusy;
  elements.downloadButton.disabled = isBusy || !state.currentResult;
}

function showError(message: string): void {
  elements.errorMessage.hidden = false;
  elements.errorMessage.textContent = message;
}

function clearError(): void {
  elements.errorMessage.hidden = true;
  elements.errorMessage.textContent = "";
}

function clearResult(): void {
  if (state.resultUrl) {
    URL.revokeObjectURL(state.resultUrl);
    state.resultUrl = null;
  }

  state.currentResult = null;
  resetResultView();
}

function resetResultView(): void {
  elements.resultImage.removeAttribute("src");
  elements.resultImage.hidden = true;
  elements.resultPlaceholder.hidden = false;
  elements.resultPlaceholder.textContent = "Здесь появится результат";
  elements.downloadButton.disabled = true;
  resetParameters();
}

function revokeCurrentUrls(): void {
  if (state.sourceUrl) {
    URL.revokeObjectURL(state.sourceUrl);
    state.sourceUrl = null;
  }

  if (state.resultUrl) {
    URL.revokeObjectURL(state.resultUrl);
    state.resultUrl = null;
  }
}

function buildDownloadName(fileName: string, outputType: string): string {
  const extension = outputType === "image/png" ? "png" : "jpg";
  const baseName = fileName.replace(/\.[^.]+$/, "") || "изображение";
  return `${baseName}-улучшенное.${extension}`;
}

function renderBrowserSupport(): void {
  const support = getBrowserSupportInfo();
  const items = [
    ["Worker", support.webWorker],
    ["Canvas", support.canvas],
    ["OffscreenCanvas", support.offscreenCanvas],
    ["createImageBitmap", support.createImageBitmap]
  ];

  elements.browserSupportSummary.innerHTML = items
    .map(([label, ok]) => `<span class="support-pill ${ok ? "is-ok" : "is-warn"}">${label}: ${ok ? "есть" : "проверить"}</span>`)
    .join("");
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Не найден элемент #${id}.`);
  }

  return element as T;
}
