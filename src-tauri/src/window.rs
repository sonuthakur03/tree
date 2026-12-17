use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{LogicalPosition, LogicalSize, Position, Size, WebviewWindow};

use crate::db::DockEdge;
use crate::error::AppError;

pub const EXPANDED_WIDTH_PX: u32 = 440;
pub const EXPANDED_HEIGHT_PX: u32 = 660;
pub const COLLAPSED_WIDTH_PX: u32 = 52;
pub const COLLAPSED_HEIGHT_PX: u32 = 56;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub edge: DockEdge,
    pub collapsed: bool,
    pub width_px: u32,
    pub always_on_top: bool,
    pub y_px: Option<f64>,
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
                y_px: None,
            }),
        }
    }

    pub fn get_state(&self) -> Result<WindowState, AppError> {
        self.state
            .lock()
            .map(|s| s.clone())
            .map_err(|_| AppError::Window("Window state mutex poisoned".to_string()))
    }

    pub fn set_state(
        &self,
        edge: DockEdge,
        collapsed: bool,
        y_px: Option<f64>,
    ) -> Result<WindowState, AppError> {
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
        if let Some(y) = y_px {
            guard.y_px = Some(y);
        }
        Ok(guard.clone())
    }
}

/// Pure geometry calculation for edge-attached left/right docking in logical pixels.
pub fn compute_dock_geometry(
    screen_w: f64,
    screen_h: f64,
    edge: DockEdge,
    collapsed: bool,
    y_override: Option<f64>,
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
    let max_y = (screen_h - height).max(0.0);
    let y = match y_override {
        Some(custom_y) => custom_y.clamp(0.0, max_y),
        None => ((screen_h - height) / 2.0).max(0.0),
    };
    (x, y, width, height)
}

/// Determines the nearest horizontal screen edge (`Left` or `Right`) and clamped `y` after a drag.
pub fn compute_nearest_edge_snap(
    cur_x: f64,
    cur_y: f64,
    win_w: f64,
    win_h: f64,
    screen_w: f64,
    screen_h: f64,
) -> (DockEdge, f64, f64) {
    let center_x = cur_x + (win_w / 2.0);
    let edge = if center_x < (screen_w / 2.0) {
        DockEdge::Left
    } else {
        DockEdge::Right
    };
    let snap_x = match edge {
        DockEdge::Left => 0.0,
        DockEdge::Right => (screen_w - win_w).max(0.0),
    };
    let snap_y = cur_y.clamp(0.0, (screen_h - win_h).max(0.0));
    (edge, snap_x, snap_y)
}

fn monitor_logical_bounds(window: &WebviewWindow) -> Result<(f64, f64, f64), AppError> {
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
        scale,
    ))
}

/// Immediately applies the docked geometry to the Tauri main window.
pub fn apply_window_dock(
    window: &WebviewWindow,
    edge: DockEdge,
    collapsed: bool,
    y_override: Option<f64>,
) -> Result<(), AppError> {
    let (screen_w, screen_h, _) = monitor_logical_bounds(window)?;
    let (x, y, w, h) = compute_dock_geometry(screen_w, screen_h, edge, collapsed, y_override);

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

/// Smoothly slides the window along the docked screen edge using ease-out cubic steps.
pub async fn apply_window_dock_animated(
    window: &WebviewWindow,
    from_collapsed: bool,
    edge: DockEdge,
    to_collapsed: bool,
    y_override: Option<f64>,
) -> Result<(), AppError> {
    if from_collapsed == to_collapsed {
        return apply_window_dock(window, edge, to_collapsed, y_override);
    }

    let (screen_w, screen_h, _) = monitor_logical_bounds(window)?;
    let (_, fy, fw, fh) =
        compute_dock_geometry(screen_w, screen_h, edge, from_collapsed, y_override);
    let (_, ty, tw, th) = compute_dock_geometry(screen_w, screen_h, edge, to_collapsed, y_override);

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

/// Reads the current window position after dragging, snaps flush to the nearest left/right edge,
/// and returns `(edge, clamped_y)`.
pub fn snap_window_to_nearest_edge(
    window: &WebviewWindow,
    collapsed: bool,
) -> Result<(DockEdge, f64), AppError> {
    let (screen_w, screen_h, scale) = monitor_logical_bounds(window)?;
    let phys_pos = window
        .outer_position()
        .map_err(|e| AppError::Window(e.to_string()))?;
    let cur_x = phys_pos.x as f64 / scale;
    let cur_y = phys_pos.y as f64 / scale;

    let win_w = if collapsed {
        COLLAPSED_WIDTH_PX as f64
    } else {
        EXPANDED_WIDTH_PX as f64
    };
    let win_h = if collapsed {
        (COLLAPSED_HEIGHT_PX as f64).min(screen_h)
    } else {
        (EXPANDED_HEIGHT_PX as f64).min(screen_h)
    };

    let (edge, snap_x, snap_y) =
        compute_nearest_edge_snap(cur_x, cur_y, win_w, win_h, screen_w, screen_h);

    window
        .set_position(Position::Logical(LogicalPosition::new(snap_x, snap_y)))
        .map_err(|e| AppError::Window(e.to_string()))?;
    Ok((edge, snap_y))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dock_geometry_expanded_and_collapsed() {
        let (rx, ry, rw, rh) = compute_dock_geometry(1920.0, 1080.0, DockEdge::Right, false, None);
        assert_eq!((rx, ry, rw, rh), (1480.0, 210.0, 440.0, 660.0));

        let (lx, ly, lw, lh) =
            compute_dock_geometry(1920.0, 1080.0, DockEdge::Left, true, Some(120.0));
        assert_eq!((lx, ly, lw, lh), (0.0, 120.0, 52.0, 56.0));
    }

    #[test]
    fn snaps_dragged_pill_to_nearest_edge_and_clamps_y() {
        let (edge_l, sx_l, sy_l) =
            compute_nearest_edge_snap(300.0, -40.0, 52.0, 56.0, 1920.0, 1080.0);
        assert_eq!(edge_l, DockEdge::Left);
        assert_eq!((sx_l, sy_l), (0.0, 0.0));

        let (edge_r, sx_r, sy_r) =
            compute_nearest_edge_snap(1500.0, 900.0, 52.0, 56.0, 1920.0, 1080.0);
        assert_eq!(edge_r, DockEdge::Right);
        assert_eq!((sx_r, sy_r), (1868.0, 900.0));
    }
}
