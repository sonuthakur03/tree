use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::sync::watch;

use crate::error::AppError;

pub const OLLAMA_ENDPOINT: &str = "http://127.0.0.1:11434";
pub const GEMINI_API_BASE: &str = "https://generativelanguage.googleapis.com/v1beta/models";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ChatRole {
    System,
    User,
    Assistant,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: ChatRole,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaStatus {
    pub available: bool,
    pub endpoint: String,
    pub models: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTokenEvent {
    pub request_id: String,
    pub token: String,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiErrorEvent {
    pub request_id: String,
    pub error: AppError,
}

pub struct AiController {
    cancels: Arc<Mutex<HashMap<String, watch::Sender<bool>>>>,
}

impl Default for AiController {
    fn default() -> Self {
        Self::new()
    }
}

impl AiController {
    pub fn new() -> Self {
        Self {
            cancels: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn cancel(&self, request_id: &str) -> Result<(), AppError> {
        if let Ok(mut map) = self.cancels.lock() {
            if let Some(tx) = map.remove(request_id) {
                let _ = tx.send(true);
            }
        }
        Ok(())
    }

    pub async fn health_check(&self, client: &reqwest::Client) -> OllamaStatus {
        let url = format!("{OLLAMA_ENDPOINT}/api/tags");
        match client
            .get(&url)
            .timeout(std::time::Duration::from_secs(3))
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                let body = resp.text().await.unwrap_or_default();
                let models = parse_ollama_tags(&body);
                OllamaStatus {
                    available: true,
                    endpoint: OLLAMA_ENDPOINT.to_string(),
                    models,
                }
            }
            _ => OllamaStatus {
                available: false,
                endpoint: OLLAMA_ENDPOINT.to_string(),
                models: Vec::new(),
            },
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn stream_chat(
        &self,
        app: AppHandle,
        client: reqwest::Client,
        request_id: String,
        provider: String,
        model: String,
        gemini_api_key: Option<String>,
        fallback_model: String,
        messages: Vec<ChatMessage>,
    ) -> Result<(), AppError> {
        if model.trim().is_empty() {
            return Err(AppError::Validation("Model name is required".to_string()));
        }

        let (tx, mut rx) = watch::channel(false);
        if let Ok(mut map) = self.cancels.lock() {
            if let Some(prev) = map.insert(request_id.clone(), tx) {
                let _ = prev.send(true);
            }
        }

        let cancels_ref = Arc::clone(&self.cancels);
        let req_id_clone = request_id.clone();

        tauri::async_runtime::spawn(async move {
            // 1. Primary: Free Gemini API if selected and key provided
            if provider == "gemini" {
                if let Some(ref api_key) = gemini_api_key {
                    match call_gemini_once(&client, api_key, &model, &messages).await {
                        Ok(reply) => {
                            let _ = app.emit(
                                "ai-token",
                                AiTokenEvent {
                                    request_id: req_id_clone.clone(),
                                    token: reply,
                                    done: true,
                                },
                            );
                            if let Ok(mut m) = cancels_ref.lock() {
                                m.remove(&req_id_clone);
                            }
                            return;
                        }
                        Err(e) => {
                            let _ = app.emit(
                                "ai-token",
                                AiTokenEvent {
                                    request_id: req_id_clone.clone(),
                                    token: format!("[Gemini unavailable ({e}); falling back to local Ollama]\n\n"),
                                    done: false,
                                },
                            );
                        }
                    }
                } else {
                    let _ = app.emit(
                        "ai-token",
                        AiTokenEvent {
                            request_id: req_id_clone.clone(),
                            token: "[No Gemini API key set; using local Ollama fallback]\n\n"
                                .to_string(),
                            done: false,
                        },
                    );
                }
            }

            // 2. Fallback / Local Mode: Low-RAM Ollama (keep_alive: 2m, num_ctx: 2048)
            let ollama_model = if provider == "gemini" {
                fallback_model
            } else {
                model
            };
            let url = format!("{OLLAMA_ENDPOINT}/api/chat");
            let payload = serde_json::json!({
                "model": ollama_model,
                "messages": messages,
                "stream": true,
                "keep_alive": "2m",
                "options": {
                    "num_ctx": 2048
                }
            });

            let resp = match client.post(&url).json(&payload).send().await {
                Ok(r) if r.status().is_success() => r,
                Ok(r) => {
                    let _ = app.emit(
                        "ai-error",
                        AiErrorEvent {
                            request_id: req_id_clone.clone(),
                            error: AppError::Ollama(format!("HTTP {}", r.status())),
                        },
                    );
                    if let Ok(mut m) = cancels_ref.lock() {
                        m.remove(&req_id_clone);
                    }
                    return;
                }
                Err(e) => {
                    let _ = app.emit(
                        "ai-error",
                        AiErrorEvent {
                            request_id: req_id_clone.clone(),
                            error: AppError::Ollama(e.to_string()),
                        },
                    );
                    if let Ok(mut m) = cancels_ref.lock() {
                        m.remove(&req_id_clone);
                    }
                    return;
                }
            };

            let mut resp = resp;
            let mut raw_buf: Vec<u8> = Vec::new();

            loop {
                if *rx.borrow() {
                    break;
                }
                tokio::select! {
                    _ = rx.changed() => {
                        if *rx.borrow() { break; }
                    }
                    chunk = resp.chunk() => {
                        match chunk {
                            Ok(Some(bytes)) => {
                                raw_buf.extend_from_slice(&bytes);
                                while let Some(pos) = raw_buf.iter().position(|&b| b == b'\n') {
                                    let line_bytes: Vec<u8> = raw_buf.drain(..=pos).collect();
                                    let line = String::from_utf8_lossy(&line_bytes).trim().to_string();
                                    if line.is_empty() { continue; }
                                    if let Some(ev) = parse_ollama_stream_line(&req_id_clone, &line) {
                                        let is_done = ev.done;
                                        let _ = app.emit("ai-token", ev);
                                        if is_done {
                                            if let Ok(mut m) = cancels_ref.lock() {
                                                m.remove(&req_id_clone);
                                            }
                                            return;
                                        }
                                    }
                                }
                            }
                            Ok(None) => break,
                            Err(e) => {
                                let _ = app.emit("ai-error", AiErrorEvent {
                                    request_id: req_id_clone.clone(),
                                    error: AppError::Ollama(e.to_string()),
                                });
                                break;
                            }
                        }
                    }
                }
            }

            if let Ok(mut m) = cancels_ref.lock() {
                m.remove(&req_id_clone);
            }
        });

        Ok(())
    }
}

fn validate_gemini_model(model: &str) -> Result<&str, String> {
    let trimmed = model.trim();
    if trimmed.is_empty()
        || trimmed.len() > 64
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return Err("Invalid Gemini model ID".to_string());
    }
    Ok(trimmed)
}

async fn call_gemini_once(
    client: &reqwest::Client,
    api_key: &str,
    model: &str,
    messages: &[ChatMessage],
) -> Result<String, String> {
    let safe_model = validate_gemini_model(model)?;
    let url = format!("{GEMINI_API_BASE}/{safe_model}:generateContent");
    let contents: Vec<serde_json::Value> = messages
        .iter()
        .filter(|m| m.role != ChatRole::System)
        .map(|m| {
            serde_json::json!({
                "role": if m.role == ChatRole::Assistant { "model" } else { "user" },
                "parts": [{ "text": m.content }]
            })
        })
        .collect();

    let resp = client
        .post(&url)
        .header("x-goog-api-key", api_key)
        .timeout(std::time::Duration::from_secs(30))
        .json(&serde_json::json!({ "contents": contents }))
        .send()
        .await
        .map_err(|_| "Network error".to_string())?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }
    let body = resp.text().await.map_err(|_| "Read error".to_string())?;
    parse_gemini_response(&body).ok_or_else(|| "Empty Gemini response".to_string())
}

pub fn parse_gemini_response(json_str: &str) -> Option<String> {
    let val: serde_json::Value = serde_json::from_str(json_str).ok()?;
    val.get("candidates")?
        .get(0)?
        .get("content")?
        .get("parts")?
        .get(0)?
        .get("text")?
        .as_str()
        .map(String::from)
}

pub fn parse_ollama_tags(json_str: &str) -> Vec<String> {
    let Ok(val) = serde_json::from_str::<serde_json::Value>(json_str) else {
        return Vec::new();
    };
    val.get("models")
        .and_then(|m| m.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("name").and_then(|n| n.as_str()).map(String::from))
                .collect()
        })
        .unwrap_or_default()
}

pub fn parse_ollama_stream_line(request_id: &str, line: &str) -> Option<AiTokenEvent> {
    let val: serde_json::Value = serde_json::from_str(line).ok()?;
    let done = val.get("done").and_then(|d| d.as_bool()).unwrap_or(false);
    let token = val
        .get("message")
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or("")
        .to_string();
    Some(AiTokenEvent {
        request_id: request_id.to_string(),
        token,
        done,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ollama_tags_and_stream_chunks_offline() {
        let tags = r#"{"models":[{"name":"dolphin-mistral:7b"},{"name":"qwen2.5:3b"}]}"#;
        let models = parse_ollama_tags(tags);
        assert_eq!(models, vec!["dolphin-mistral:7b", "qwen2.5:3b"]);

        let line = r#"{"model":"dolphin-mistral:7b","message":{"role":"assistant","content":"Hello"},"done":false}"#;
        let ev = parse_ollama_stream_line("req-1", line).expect("valid stream line");
        assert_eq!(ev.request_id, "req-1");
        assert_eq!(ev.token, "Hello");
        assert!(!ev.done);
    }

    #[test]
    fn parses_gemini_generate_content_response_offline() {
        let sample = r#"{
          "candidates": [{
            "content": {
              "parts": [{ "text": "Here is a concise study summary." }]
            }
          }]
        }"#;
        let text = parse_gemini_response(sample).expect("valid gemini response");
        assert_eq!(text, "Here is a concise study summary.");
        assert!(parse_gemini_response("{}").is_none());
        assert!(validate_gemini_model("gemini-2.5-flash").is_ok());
        assert!(validate_gemini_model("../bad?key=1").is_err());

        let ctrl = AiController::new();
        assert!(ctrl.cancel("missing-id").is_ok());
    }
}
