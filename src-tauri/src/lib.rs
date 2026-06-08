use std::{fs, path::PathBuf, time::Duration};

use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager,
};

const DEFAULT_BASE_URL: &str = "https://api.openai.com/v1";
const DEFAULT_MODEL: &str = "gpt-4.1-mini";
const DEFAULT_TARGET_LANGUAGE: &str = "简体中文";
const DEFAULT_SYSTEM_PROMPT: &str = "You are a professional translation engine. Translate accurately and naturally. Preserve meaning, tone, formatting, names, numbers, and code blocks. Return only the translated text.";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct AppSettings {
    base_url: String,
    model: String,
    api_key: String,
    target_language: String,
    system_prompt: String,
    temperature: f32,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            base_url: DEFAULT_BASE_URL.to_string(),
            model: DEFAULT_MODEL.to_string(),
            api_key: String::new(),
            target_language: DEFAULT_TARGET_LANGUAGE.to_string(),
            system_prompt: DEFAULT_SYSTEM_PROMPT.to_string(),
            temperature: 0.2,
        }
    }
}

impl AppSettings {
    fn normalized(mut self) -> Self {
        let defaults = Self::default();

        if self.base_url.trim().is_empty() {
            self.base_url = defaults.base_url;
        } else {
            self.base_url = self.base_url.trim().trim_end_matches('/').to_string();
        }

        if self.model.trim().is_empty() {
            self.model = defaults.model;
        } else {
            self.model = self.model.trim().to_string();
        }

        if self.target_language.trim().is_empty() {
            self.target_language = defaults.target_language;
        } else {
            self.target_language = self.target_language.trim().to_string();
        }

        if self.system_prompt.trim().is_empty() {
            self.system_prompt = defaults.system_prompt;
        } else {
            self.system_prompt = self.system_prompt.trim().to_string();
        }

        self.api_key = self.api_key.trim().to_string();
        self.temperature = self.temperature.clamp(0.0, 1.0);
        self
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TranslationResult {
    translated_text: String,
    model: String,
}

#[tauri::command]
fn load_settings(app: AppHandle) -> Result<AppSettings, String> {
    let path = settings_path(&app)?;

    if !path.exists() {
        return Ok(AppSettings::default());
    }

    let raw = fs::read_to_string(&path).map_err(|error| format!("读取设置失败: {error}"))?;
    let settings =
        serde_json::from_str::<AppSettings>(&raw).map_err(|error| format!("解析设置失败: {error}"))?;

    Ok(settings.normalized())
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: AppSettings) -> Result<AppSettings, String> {
    let settings = settings.normalized();
    let path = settings_path(&app)?;
    let raw =
        serde_json::to_string_pretty(&settings).map_err(|error| format!("序列化设置失败: {error}"))?;

    fs::write(path, raw).map_err(|error| format!("保存设置失败: {error}"))?;
    Ok(settings)
}

#[tauri::command]
async fn translate_text(text: String, settings: AppSettings) -> Result<TranslationResult, String> {
    let text = text.trim();
    let settings = settings.normalized();

    if text.is_empty() {
        return Err("请输入要翻译的文本".to_string());
    }

    if settings.api_key.is_empty() {
        return Err("请先在设置中填写 API Key".to_string());
    }

    let endpoint = chat_completions_url(&settings.base_url)?;
    let user_prompt = format!(
        "Translate the text below into {}. Preserve the original structure, line breaks, code blocks, numbers, links, and names. Return only the translated text.

<text>
{}
</text>",
        settings.target_language, text
    );

    let body = json!({
        "model": settings.model,
        "temperature": settings.temperature,
        "messages": [
            {
                "role": "system",
                "content": settings.system_prompt,
            },
            {
                "role": "user",
                "content": user_prompt,
            }
        ],
    });

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .user_agent("FloatLng/0.1.0")
        .build()
        .map_err(|error| format!("创建 HTTP 客户端失败: {error}"))?;

    let response = client
        .post(endpoint)
        .bearer_auth(&settings.api_key)
        .json(&body)
        .send()
        .await
        .map_err(|error| format!("请求翻译接口失败: {error}"))?;

    let status = response.status();
    let payload = response
        .json::<serde_json::Value>()
        .await
        .map_err(|error| format!("读取翻译响应失败: {error}"))?;

    if !status.is_success() {
        let api_message = payload
            .pointer("/error/message")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("未知 API 错误");

        return Err(format!("翻译接口返回 {status}: {api_message}"));
    }

    let translated_text = payload
        .pointer("/choices/0/message/content")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|content| !content.is_empty())
        .ok_or_else(|| "翻译接口没有返回有效译文".to_string())?;

    Ok(TranslationResult {
        translated_text: translated_text.to_string(),
        model: payload
            .get("model")
            .and_then(serde_json::Value::as_str)
            .unwrap_or(&settings.model)
            .to_string(),
    })
}

#[tauri::command]
fn hide_main_window(app: AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "找不到主窗口".to_string())?;

    window.hide().map_err(|error| format!("隐藏窗口失败: {error}"))
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            setup_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            translate_text,
            hide_main_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running FloatLng");
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|error| format!("读取配置目录失败: {error}"))?;

    fs::create_dir_all(&config_dir).map_err(|error| format!("创建配置目录失败: {error}"))?;
    Ok(config_dir.join("settings.json"))
}

fn chat_completions_url(base_url: &str) -> Result<String, String> {
    let trimmed = base_url.trim().trim_end_matches('/');

    if trimmed.is_empty() {
        return Err("Base URL 不能为空".to_string());
    }

    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Base URL 必须以 http:// 或 https:// 开头".to_string());
    }

    if trimmed.ends_with("/chat/completions") {
        Ok(trimmed.to_string())
    } else {
        Ok(format!("{trimmed}/chat/completions"))
    }
}

fn setup_tray(app: &mut tauri::App) -> tauri::Result<()> {
    let show_i = MenuItem::with_id(app, "show", "Show FloatLng", true, None::<&str>)?;
    let hide_i = MenuItem::with_id(app, "hide", "Hide", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_i, &hide_i, &quit_i])?;

    TrayIconBuilder::new()
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("FloatLng")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => reveal_main_window(app),
            "hide" => hide_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

fn reveal_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_always_on_top(true);
        let _ = window.set_focus();
    }
}

fn hide_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        match window.is_visible() {
            Ok(true) => {
                let _ = window.hide();
            }
            _ => reveal_main_window(app),
        }
    }
}
