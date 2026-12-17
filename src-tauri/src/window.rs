use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{LogicalPosition, LogicalSize, Position, Size, WebviewWindow};

use crate::db::DockEdge;
use crate::error::AppError;

pub const EXPANDED_WIDTH_PX: u32 = 440;
pub const EXPANDED_HEIGHT_PX: u32 = 640;
pub const COLLAPSED_WIDTH_PX: u32 = 52;
pub const COLLAPSED_HEIGHT_PX: u32 = 56;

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

/// Pure geometry calculation for compact, edge-attached left/right docking in logical pixels.
/// When collapsed, produces a small edge-attached logo tab flush against the screen side.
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

fn monitor_logical_bounds(window: &WebviewWindow) -> Result<(f64, f64), AppError> {
    let monitor = window
        .current_monitor()
        .map_err(|e| AppError::Window(e.to_string()))?
        .or_else(|| window.primary_monitor().ok().flatten())
        .ok_or_else(|| AppError::Window("No active monitor found".to_string()))?;

    let scale = monitor.scale_factor();
    let phys_size = monitor.size();
    Ok((
        phys_size.width as f64 / scale,
        phys_size.height as f64 / scale,
    ))
}

/// Immediately applies the docked geometry to the Tauri main window.
pub fn apply_window_dock(
    window: &WebviewWindow,
    edge: DockEdge,
    collapsed: bool,
) -> Result<(), AppError> {
    let (screen_w, screen_h) = monitor_logical_bounds(window)?;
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

/// Smoothly slides the window width/position along the docked screen edge using ease-out cubic steps.
pub async fn apply_window_dock_animated(
    window: &WebviewWindow,
    from_collapsed: bool,
    edge: DockEdge,
    to_collapsed: bool,
) -> Result<(), AppError> {
    if from_collapsed == to_collapsed {
        return apply_window_dock(window, edge, to_collapsed);
    }

    let (screen_w, screen_h) = monitor_logical_bounds(window)?;
    let (_, fy, fw, fh) = compute_dock_geometry(screen_w, screen_h, edge, from_collapsed);
    let (_, ty, tw, th) = compute_dock_geometry(screen_w, screen_h, edge, to_collapsed);

    let steps = 10u32;
    for step in 1..=steps {
        let t = (step as f64) / (steps as f64);
        let ease = 1.0 - (1.0 - t).powi(3);
        let w = fw + (tw - fw) * ease;
        let h = fh + (th - fh) * ease;
        let y = fy + (ty - fy) * ease;
        let x = match edge {
            DockEdge::Left => 0.0,
            DockEdge::Right => (screen_w - w).max(0.0),
        };

        let _ = window.set_size(Size::Logical(LogicalSize::new(w, h)));
        let _ = window.set_position(Position::Logical(LogicalPosition::new(x, y)));
        tokio::time::sleep(Duration::from_millis(14)).await;
    }

    window
        .set_always_on_top(true)
        .map_err(|e| AppError::Window(e.to_string()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dock_geometry_expanded_wider_centered() {
        let (rx, ry, rw, rh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Right, false);
        assert_eq!((rx, ry, rw, rh), (1480.0, 220.0, 440.0, 640.0));

        let (lx, ly, lw, lh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Left, false);
        assert_eq!((lx, ly, lw, lh), (0.0, 220.0, 440.0, 640.0));
    }

    #[test]
    fn dock_geometry_collapsed_logo_tab_flush_to_edge() {
        let (rx, ry, rw, rh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Right, true);
        assert_eq!((rx, ry, rw, rh), (1868.0, 512.0, 52.0, 56.0));

        let (lx, ly, lw, lh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Left, true);
        assert_eq!((lx, ly, lw, lh), (0.0, 512.0, 52.0, 56.0));
    }
}
