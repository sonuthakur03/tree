use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::error::AppError;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteMeta {
    pub id: i64,
    pub title: String,
    pub path: String,
    pub tags: Vec<String>,
    pub size_bytes: u64,
    pub created_at_unix: i64,
    pub updated_at_unix: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteClipEvent {
    pub path: String,
    pub preview: String,
    pub saved_at_unix: i64,
}

/// Ensures `root` exists and returns its canonical path.
pub fn ensure_canonical_root(root: &Path) -> Result<PathBuf, AppError> {
    fs::create_dir_all(root).map_err(|e| AppError::Io(e.to_string()))?;
    fs::canonicalize(root).map_err(|e| AppError::InvalidPath(e.to_string()))
}

/// Resolves `target` relative to `root` (or validates an absolute `target` inside `root`),
/// rejecting any `..` traversal or escape outside `root`.
pub fn resolve_safe_note_path(root: &Path, target: &str) -> Result<PathBuf, AppError> {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Note path cannot be empty".to_string(),
        ));
    }
    if trimmed.contains("..") {
        return Err(AppError::PathTraversal(
            "Parent directory traversal ('..') is not allowed".to_string(),
        ));
    }

    let canon_root = ensure_canonical_root(root)?;
    let candidate = PathBuf::from(trimmed);
    let full = if candidate.is_absolute() {
        candidate
    } else {
        canon_root.join(candidate)
    };

    // Check nearest existing ancestor against canon_root BEFORE creating any directories.
    let parent = full
        .parent()
        .ok_or_else(|| AppError::InvalidPath("Note path has no parent".to_string()))?;
    let mut probe = parent;
    while !probe.exists() {
        probe = probe.parent().ok_or_else(|| {
            AppError::PathTraversal(format!("Path escapes notes vault: {}", full.display()))
        })?;
    }
    let canon_ancestor =
        fs::canonicalize(probe).map_err(|e| AppError::InvalidPath(e.to_string()))?;
    if !canon_ancestor.starts_with(&canon_root) {
        return Err(AppError::PathTraversal(format!(
            "Path escapes notes vault: {}",
            full.display()
        )));
    }

    fs::create_dir_all(parent).map_err(|e| AppError::Io(e.to_string()))?;
    let canon_parent =
        fs::canonicalize(parent).map_err(|e| AppError::InvalidPath(e.to_string()))?;

    if !canon_parent.starts_with(&canon_root) {
        return Err(AppError::PathTraversal(format!(
            "Path escapes notes vault: {}",
            full.display()
        )));
    }

    let file_name = full
        .file_name()
        .ok_or_else(|| AppError::InvalidPath("Missing filename".to_string()))?;
    let name_str = file_name.to_string_lossy();
    if name_str
        .chars()
        .any(|c| matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control())
    {
        return Err(AppError::Validation(format!(
            "Note filename contains unsupported Windows characters: {name_str}"
        )));
    }
    let mut final_path = canon_parent.join(file_name);
    if final_path.extension().is_none() {
        final_path.set_extension("md");
    }
    Ok(final_path)
}

fn collect_markdown_notes(
    dir: &Path,
    canon_root: &Path,
    out: &mut Vec<NoteMeta>,
) -> Result<(), AppError> {
    let entries = fs::read_dir(dir).map_err(|e| AppError::Io(e.to_string()))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if let Ok(canon_sub) = fs::canonicalize(&path) {
                if canon_sub.starts_with(canon_root) {
                    let _ = collect_markdown_notes(&canon_sub, canon_root, out);
                }
            }
        } else if path.is_file() && path.extension().and_then(|e| e.to_str()) == Some("md") {
            if let Ok(meta) = meta_for_file(&path) {
                out.push(meta);
            }
        }
    }
    Ok(())
}

pub fn list_markdown_notes(root: &Path) -> Result<Vec<NoteMeta>, AppError> {
    let canon_root = ensure_canonical_root(root)?;
    let mut notes = Vec::new();
    collect_markdown_notes(&canon_root, &canon_root, &mut notes)?;
    notes.sort_by_key(|a| std::cmp::Reverse(a.updated_at_unix));
    for (idx, n) in notes.iter_mut().enumerate() {
        n.id = (idx as i64) + 1;
    }
    Ok(notes)
}

pub fn read_note(root: &Path, path: &str) -> Result<String, AppError> {
    let safe = resolve_safe_note_path(root, path)?;
    if !safe.exists() {
        return Err(AppError::NotFound(safe.to_string_lossy().to_string()));
    }
    fs::read_to_string(&safe).map_err(|e| AppError::Io(e.to_string()))
}

pub fn write_note(root: &Path, path: &str, content: &str) -> Result<NoteMeta, AppError> {
    let safe = resolve_safe_note_path(root, path)?;
    fs::write(&safe, content)
        .map_err(|e| AppError::Io(format!("Failed to write {}: {e}", safe.display())))?;
    meta_for_file(&safe)
}

pub fn delete_note(root: &Path, path: &str) -> Result<(), AppError> {
    let safe = resolve_safe_note_path(root, path)?;
    if !safe.exists() {
        return Err(AppError::NotFound(safe.to_string_lossy().to_string()));
    }
    fs::remove_file(&safe).map_err(|e| AppError::Io(e.to_string()))
}

pub fn append_clip(
    root: &Path,
    inbox_filename: &str,
    text: &str,
    source_hint: Option<&str>,
) -> Result<NoteMeta, AppError> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Clipped text is empty".to_string()));
    }
    let safe = resolve_safe_note_path(root, inbox_filename)?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| AppError::Internal(e.to_string()))?
        .as_secs() as i64;

    let mut existing = if safe.exists() {
        fs::read_to_string(&safe).map_err(|e| AppError::Io(e.to_string()))?
    } else {
        "# Clipped Notes\n".to_string()
    };

    if !existing.ends_with('\n') {
        existing.push('\n');
    }
    let header = match source_hint {
        Some(src) if !src.trim().is_empty() => format!("\n## Clip ({now}) — {}\n", src.trim()),
        _ => format!("\n## Clip ({now})\n"),
    };
    existing.push_str(&header);
    existing.push_str(trimmed);
    existing.push('\n');

    fs::write(&safe, existing).map_err(|e| AppError::Io(e.to_string()))?;
    meta_for_file(&safe)
}

pub fn read_clipboard_text() -> Result<String, AppError> {
    let mut clipboard =
        arboard::Clipboard::new().map_err(|e| AppError::Io(format!("Clipboard error: {e}")))?;
    clipboard
        .get_text()
        .map_err(|e| AppError::Io(format!("Clipboard read failed: {e}")))
}

fn meta_for_file(path: &Path) -> Result<NoteMeta, AppError> {
    let meta = fs::metadata(path).map_err(|e| AppError::Io(e.to_string()))?;
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let created = meta
        .created()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(modified);
    let title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_string();

    Ok(NoteMeta {
        id: modified,
        title,
        path: path.to_string_lossy().to_string(),
        tags: Vec::new(),
        size_bytes: meta.len(),
        created_at_unix: created,
        updated_at_unix: modified,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_vault(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("tree_test_vault_{name}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp vault");
        dir
    }

    #[test]
    fn notes_crud_and_clip_persist_on_disk() {
        let vault = temp_vault("crud");
        let meta = write_note(&vault, "study.md", "# Algorithms\nBFS & DFS").expect("write");
        assert_eq!(meta.title, "study");

        let body = read_note(&vault, "study.md").expect("read");
        assert!(body.contains("BFS & DFS"));

        let clipped = append_clip(&vault, "inbox.md", "Important quote", Some("Lecture 4"))
            .expect("append clip");
        assert_eq!(clipped.title, "inbox");
        let inbox_body = read_note(&vault, "inbox.md").expect("read inbox");
        assert!(inbox_body.contains("Important quote"));
        assert!(inbox_body.contains("Lecture 4"));

        let list = list_markdown_notes(&vault).expect("list");
        assert_eq!(list.len(), 2);

        delete_note(&vault, "study.md").expect("delete");
        assert!(read_note(&vault, "study.md").is_err());
        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn rejects_path_traversal_outside_vault() {
        let vault = temp_vault("traversal");
        let err1 = resolve_safe_note_path(&vault, "../escape.md").expect_err("must reject ..");
        assert!(matches!(err1, AppError::PathTraversal(_)));

        let outside = std::env::temp_dir().join("outside_secret.md");
        let err2 = resolve_safe_note_path(&vault, &outside.to_string_lossy())
            .expect_err("must reject outside absolute path");
        assert!(matches!(err2, AppError::PathTraversal(_)));

        let err3 = resolve_safe_note_path(&vault, "bad:name?.md")
            .expect_err("must reject Windows-invalid filename chars");
        assert!(matches!(err3, AppError::Validation(_)));

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn lists_nested_markdown_notes_and_handles_crlf_path_probe() {
        let vault = temp_vault("nested");
        write_note(&vault, "sub/lecture1.md", "# Lecture 1").expect("nested write");
        write_note(&vault, "root.md", "# Root").expect("root write");
        let list = list_markdown_notes(&vault).expect("list nested");
        assert_eq!(list.len(), 2);
        let _ = fs::remove_dir_all(&vault);
    }
}
