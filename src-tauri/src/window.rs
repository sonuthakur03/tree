use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{LogicalPosition, LogicalSize, Position, Size, WebviewWindow};

use crate::db::DockEdge;
use crate::error::AppError;

pub const EXPANDED_WIDTH_PX: u32 = 360;
pub const EXPANDED_HEIGHT_PX: u32 = 600;
pub const COLLAPSED_WIDTH_PX: u32 = 44;
pub const COLLAPSED_HEIGHT_PX: u32 = 180;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub edge: DockEdge,
    pub collapsed: bool,
    pub width_px: u32,
    pub always_on_top: bool,
}

pub struct WindowController {
    state: Mutex<WindowState>,
}

impl WindowController {
    pub fn new(initial_edge: DockEdge) -> Self {
        Self {
            state: Mutex::new(WindowState {
                edge: initial_edge,
                collapsed: false,
                width_px: EXPANDED_WIDTH_PX,
                always_on_top: true,
            }),
        }
    }

    pub fn get_state(&self) -> Result<WindowState, AppError> {
        self.state
            .lock()
            .map(|s| s.clone())
            .map_err(|_| AppError::Window("Window state mutex poisoned".to_string()))
    }

    pub fn set_state(&self, edge: DockEdge, collapsed: bool) -> Result<WindowState, AppError> {
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::Window("Window state mutex poisoned".to_string()))?;
        guard.edge = edge;
        guard.collapsed = collapsed;
        guard.width_px = if collapsed {
            COLLAPSED_WIDTH_PX
        } else {
            EXPANDED_WIDTH_PX
        };
        Ok(guard.clone())
    }
}

/// Pure geometry calculation for compact, vertically centered left/right docking in logical pixels.
pub fn compute_dock_geometry(
    screen_w: f64,
    screen_h: f64,
    edge: DockEdge,
    collapsed: bool,
) -> (f64, f64, f64, f64) {
    let width = if collapsed {
        COLLAPSED_WIDTH_PX as f64
    } else {
        EXPANDED_WIDTH_PX as f64
    };
    let height = if collapsed {
        (COLLAPSED_HEIGHT_PX as f64).min(screen_h)
    } else {
        (EXPANDED_HEIGHT_PX as f64).min(screen_h)
    };
    let x = match edge {
        DockEdge::Left => 0.0,
        DockEdge::Right => (screen_w - width).max(0.0),
    };
    let y = ((screen_h - height) / 2.0).max(0.0);
    (x, y, width, height)
}

/// Applies the docked geometry to the Tauri main window using monitor logical dimensions.
pub fn apply_window_dock(
    window: &WebviewWindow,
    edge: DockEdge,
    collapsed: bool,
) -> Result<(), AppError> {
    let monitor = window
        .current_monitor()
        .map_err(|e| AppError::Window(e.to_string()))?
        .or_else(|| window.primary_monitor().ok().flatten())
        .ok_or_else(|| AppError::Window("No active monitor found".to_string()))?;

    let scale = monitor.scale_factor();
    let phys_size = monitor.size();
    let screen_w = phys_size.width as f64 / scale;
    let screen_h = phys_size.height as f64 / scale;

    let (x, y, w, h) = compute_dock_geometry(screen_w, screen_h, edge, collapsed);

    window
        .set_size(Size::Logical(LogicalSize::new(w, h)))
        .map_err(|e| AppError::Window(e.to_string()))?;
    window
        .set_position(Position::Logical(LogicalPosition::new(x, y)))
        .map_err(|e| AppError::Window(e.to_string()))?;
    window
        .set_always_on_top(true)
        .map_err(|e| AppError::Window(e.to_string()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dock_geometry_expanded_compact_centered() {
        let (rx, ry, rw, rh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Right, false);
        assert_eq!((rx, ry, rw, rh), (1560.0, 240.0, 360.0, 600.0));

        let (lx, ly, lw, lh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Left, false);
        assert_eq!((lx, ly, lw, lh), (0.0, 240.0, 360.0, 600.0));
    }

    #[test]
    fn dock_geometry_collapsed_pill_centered_vertically() {
        let (rx, ry, rw, rh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Right, true);
        assert_eq!((rx, ry, rw, rh), (1876.0, 450.0, 44.0, 180.0));

        let (lx, ly, lw, lh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Left, true);
        assert_eq!((lx, ly, lw, lh), (0.0, 450.0, 44.0, 180.0));
    }
}
