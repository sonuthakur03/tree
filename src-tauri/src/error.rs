use serde::{Deserialize, Serialize};

/// Typed application error serialized across the Tauri IPC boundary.
#[derive(Debug, Clone, Serialize, Deserialize, thiserror::Error)]
#[serde(tag = "code", content = "message", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AppError {
    #[error("Invalid path: {0}")]
    InvalidPath(String),

    #[error("Path traversal rejected: {0}")]
    PathTraversal(String),

    #[error("Resource not found: {0}")]
    NotFound(String),

    #[error("Invalid input: {0}")]
    Validation(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Filesystem I/O error: {0}")]
    Io(String),

    #[error("Network request failed: {0}")]
    Network(String),

    #[error("Media engine / yt-dlp error: {0}")]
    Media(String),

    #[error("Focus Mode OS hook error: {0}")]
    FocusHook(String),

    #[error("Protected system process cannot be modified: {0}")]
    ProtectedProcess(String),

    #[error("Screenshot capture failed: {0}")]
    Screenshot(String),

    #[error("Ollama AI service unavailable or failed: {0}")]
    Ollama(String),

    #[error("Window operation failed: {0}")]
    Window(String),

    #[error("Internal error: {0}")]
    Internal(String),
}
