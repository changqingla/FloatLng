import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlertCircle,
  Check,
  Clipboard,
  Copy,
  EyeOff,
  Languages,
  Loader2,
  Save,
  Send,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type MouseEvent } from "react";

type AppSettings = {
  baseUrl: string;
  model: string;
  apiKey: string;
  targetLanguage: string;
  systemPrompt: string;
  temperature: number;
};

type TranslationResult = {
  translatedText: string;
  model: string;
};

const defaultSettings: AppSettings = {
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4.1-mini",
  apiKey: "",
  targetLanguage: "简体中文",
  systemPrompt:
    "You are a professional translation engine. Translate accurately and naturally. Preserve meaning, tone, formatting, names, numbers, and code blocks. Return only the translated text.",
  temperature: 0.2,
};

const targetLanguages = [
  "简体中文",
  "English",
  "日本語",
  "한국어",
  "Français",
  "Deutsch",
  "Español",
  "Português",
  "Italiano",
  "Русский",
];

function normalizeSettings(settings: AppSettings): AppSettings {
  return {
    ...defaultSettings,
    ...settings,
    baseUrl: settings.baseUrl?.trim() || defaultSettings.baseUrl,
    model: settings.model?.trim() || defaultSettings.model,
    targetLanguage:
      settings.targetLanguage?.trim() || defaultSettings.targetLanguage,
    systemPrompt: settings.systemPrompt?.trim() || defaultSettings.systemPrompt,
    temperature: Number.isFinite(settings.temperature)
      ? Math.min(1, Math.max(0, settings.temperature))
      : defaultSettings.temperature,
  };
}

function getErrorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "操作失败";
}

function isInteractiveElement(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(target.closest("button, input, select, textarea"))
  );
}

export default function App() {
  const [sourceText, setSourceText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const canTranslate = useMemo(
    () => sourceText.trim().length > 0 && !loading,
    [loading, sourceText],
  );

  useEffect(() => {
    invoke<AppSettings>("load_settings")
      .then((loadedSettings) => setSettings(normalizeSettings(loadedSettings)))
      .catch(() => {
        setNotice("当前处于前端预览模式，桌面功能需通过 Tauri 启动。");
      });
  }, []);

  function updateSettings(patch: Partial<AppSettings>) {
    setSettings((current) => normalizeSettings({ ...current, ...patch }));
    setNotice("");
    setError("");
  }

  async function saveSettings(nextSettings = settings) {
    const normalized = normalizeSettings(nextSettings);
    setSaving(true);
    setError("");

    try {
      const savedSettings = await invoke<AppSettings>("save_settings", {
        settings: normalized,
      });
      const next = normalizeSettings(savedSettings);
      setSettings(next);
      setNotice("设置已保存");
      return next;
    } catch (saveError) {
      setError(getErrorMessage(saveError));
      return normalized;
    } finally {
      setSaving(false);
    }
  }

  async function translate() {
    const text = sourceText.trim();
    if (!text) {
      setError("请输入要翻译的文本");
      return;
    }

    if (!settings.apiKey.trim()) {
      setSettingsOpen(true);
      setError("请先填写 API Key");
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      const currentSettings = await saveSettings();
      const result = await invoke<TranslationResult>("translate_text", {
        text,
        settings: currentSettings,
      });
      setTranslatedText(result.translatedText);
      setNotice(`已使用 ${result.model} 翻译`);
    } catch (translateError) {
      setError(getErrorMessage(translateError));
    } finally {
      setLoading(false);
    }
  }

  async function pasteFromClipboard() {
    setError("");

    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setSourceText(text);
      }
    } catch {
      setError("无法读取剪贴板，请直接在输入框粘贴。");
    }
  }

  async function copyTranslation() {
    if (!translatedText) return;

    try {
      await navigator.clipboard.writeText(translatedText);
      setNotice("译文已复制");
      setError("");
    } catch {
      setError("复制失败");
    }
  }

  async function startWindowDrag(event: MouseEvent<HTMLElement>) {
    if (event.button !== 0 || isInteractiveElement(event.target)) {
      return;
    }

    event.preventDefault();

    try {
      await getCurrentWindow().startDragging();
    } catch {
      setNotice("前端预览模式无法拖动窗口");
    }
  }

  async function hideWindow() {
    setError("");

    try {
      await getCurrentWindow().hide();
      return;
    } catch (windowError) {
      try {
        await invoke("hide_main_window");
        return;
      } catch (invokeError) {
        setError(`隐藏窗口失败: ${getErrorMessage(invokeError || windowError)}`);
      }
    }
  }

  return (
    <main className="app-shell">
      <header className="titlebar" onMouseDown={startWindowDrag}>
        <div className="brand-mark" aria-hidden="true">
          FL
        </div>
        <div className="title-group">
          <span className="app-name">FloatLng</span>
          <span className="app-subtitle">Floating translator</span>
        </div>
        <div className="window-actions">
          <button
            className="icon-button"
            type="button"
            aria-label="隐藏窗口"
            title="隐藏窗口"
            onClick={hideWindow}
          >
            <EyeOff size={17} />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label="设置"
            title="设置"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={17} />
          </button>
        </div>
      </header>

      <section className="content">
        <div className="control-row">
          <label className="language-field">
            <Languages size={17} />
            <select
              value={settings.targetLanguage}
              onChange={(event) =>
                updateSettings({ targetLanguage: event.target.value })
              }
            >
              {targetLanguages.map((language) => (
                <option key={language} value={language}>
                  {language}
                </option>
              ))}
            </select>
          </label>

          <button
            className="secondary-button"
            type="button"
            onClick={pasteFromClipboard}
          >
            <Clipboard size={17} />
            粘贴
          </button>
        </div>

        <div className="workspace">
          <label className="text-panel">
            <span>原文</span>
            <textarea
              value={sourceText}
              placeholder="输入或粘贴要翻译的文本"
              onChange={(event) => setSourceText(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  void translate();
                }
              }}
            />
          </label>

          <div className="action-row">
            <button
              className="primary-button"
              type="button"
              disabled={!canTranslate}
              onClick={() => void translate()}
            >
              {loading ? (
                <Loader2 className="spin" size={18} />
              ) : (
                <Send size={18} />
              )}
              翻译
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setSourceText("");
                setTranslatedText("");
                setError("");
                setNotice("");
              }}
            >
              <Trash2 size={17} />
              清空
            </button>
          </div>

          <section className="text-panel result-panel">
            <div className="panel-heading">
              <span>译文</span>
              <button
                className="icon-button light"
                type="button"
                aria-label="复制译文"
                title="复制译文"
                disabled={!translatedText}
                onClick={copyTranslation}
              >
                <Copy size={17} />
              </button>
            </div>
            <div className={translatedText ? "result-text" : "result-text empty"}>
              {loading
                ? "翻译中..."
                : translatedText || "译文会显示在这里"}
            </div>
          </section>
        </div>

        <footer className="status-line" aria-live="polite">
          {error ? (
            <span className="status error">
              <AlertCircle size={15} />
              {error}
            </span>
          ) : notice ? (
            <span className="status ok">
              <Check size={15} />
              {notice}
            </span>
          ) : (
            <span />
          )}
        </footer>
      </section>

      {settingsOpen ? (
        <aside className="settings-pane">
          <div className="settings-header">
            <div>
              <h2>设置</h2>
              <p>OpenAI-compatible API</p>
            </div>
            <button
              className="icon-button light"
              type="button"
              aria-label="关闭设置"
              title="关闭设置"
              onClick={() => setSettingsOpen(false)}
            >
              <X size={18} />
            </button>
          </div>

          <div className="settings-body">
            <label className="field">
              <span>Base URL</span>
              <input
                value={settings.baseUrl}
                spellCheck={false}
                onChange={(event) =>
                  updateSettings({ baseUrl: event.target.value })
                }
              />
            </label>

            <label className="field">
              <span>Model</span>
              <input
                value={settings.model}
                spellCheck={false}
                onChange={(event) =>
                  updateSettings({ model: event.target.value })
                }
              />
            </label>

            <label className="field">
              <span>API Key</span>
              <input
                type="password"
                value={settings.apiKey}
                spellCheck={false}
                onChange={(event) =>
                  updateSettings({ apiKey: event.target.value })
                }
              />
            </label>

            <label className="field">
              <span>目标语言</span>
              <select
                value={settings.targetLanguage}
                onChange={(event) =>
                  updateSettings({ targetLanguage: event.target.value })
                }
              >
                {targetLanguages.map((language) => (
                  <option key={language} value={language}>
                    {language}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Temperature</span>
              <input
                type="number"
                min="0"
                max="1"
                step="0.1"
                value={settings.temperature}
                onChange={(event) =>
                  updateSettings({
                    temperature: Number(event.target.value),
                  })
                }
              />
            </label>

            <label className="field">
              <span>System Prompt</span>
              <textarea
                className="prompt-input"
                value={settings.systemPrompt}
                onChange={(event) =>
                  updateSettings({ systemPrompt: event.target.value })
                }
              />
            </label>
          </div>

          <div className="settings-footer">
            <button
              className="secondary-button"
              type="button"
              onClick={() => setSettingsOpen(false)}
            >
              <X size={17} />
              关闭
            </button>
            <button
              className="primary-button"
              type="button"
              disabled={saving}
              onClick={() => void saveSettings().then(() => setSettingsOpen(false))}
            >
              {saving ? <Loader2 className="spin" size={18} /> : <Save size={18} />}
              保存
            </button>
          </div>
        </aside>
      ) : null}
    </main>
  );
}
