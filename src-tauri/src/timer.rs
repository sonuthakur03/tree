use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::db::DbState;
use crate::error::AppError;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TimerMode {
    PomodoroWork,
    PomodoroShortBreak,
    PomodoroLongBreak,
    Custom,
    Stopwatch,
}

impl TimerMode {
    pub fn as_db_str(self) -> &'static str {
        match self {
            Self::PomodoroWork => "pomodoro_work",
            Self::PomodoroShortBreak => "pomodoro_short_break",
            Self::PomodoroLongBreak => "pomodoro_long_break",
            Self::Custom => "custom",
            Self::Stopwatch => "stopwatch",
        }
    }

    pub fn from_db_str(s: &str) -> Result<Self, AppError> {
        match s {
            "pomodoro_work" => Ok(Self::PomodoroWork),
            "pomodoro_short_break" => Ok(Self::PomodoroShortBreak),
            "pomodoro_long_break" => Ok(Self::PomodoroLongBreak),
            "custom" => Ok(Self::Custom),
            "stopwatch" => Ok(Self::Stopwatch),
            other => Err(AppError::Database(format!("Unknown timer mode: {other}"))),
        }
    }

    pub fn default_duration_secs(self) -> Option<u32> {
        match self {
            Self::PomodoroWork => Some(25 * 60),
            Self::PomodoroShortBreak => Some(5 * 60),
            Self::PomodoroLongBreak => Some(15 * 60),
            Self::Custom => Some(10 * 60),
            Self::Stopwatch => None,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TimerStatus {
    Idle,
    Running,
    Paused,
    Completed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerStartRequest {
    pub mode: TimerMode,
    pub duration_secs: Option<u32>,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TimerState {
    pub mode: TimerMode,
    pub status: TimerStatus,
    pub elapsed_secs: u32,
    pub target_secs: Option<u32>,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerSession {
    pub id: i64,
    pub mode: TimerMode,
    pub label: Option<String>,
    pub target_secs: Option<u32>,
    pub actual_secs: u32,
    pub completed: bool,
    pub started_at_unix: i64,
    pub ended_at_unix: i64,
}

struct InnerTimer {
    state: TimerState,
    started_at_unix: Option<i64>,
    generation: u64,
}

pub struct TimerController {
    inner: Arc<Mutex<InnerTimer>>,
}

impl Default for TimerController {
    fn default() -> Self {
        Self::new()
    }
}

impl TimerController {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(InnerTimer {
                state: TimerState {
                    mode: TimerMode::PomodoroWork,
                    status: TimerStatus::Idle,
                    elapsed_secs: 0,
                    target_secs: TimerMode::PomodoroWork.default_duration_secs(),
                    label: None,
                },
                started_at_unix: None,
                generation: 0,
            })),
        }
    }

    pub fn get_state(&self) -> Result<TimerState, AppError> {
        self.inner
            .lock()
            .map(|g| g.state.clone())
            .map_err(|_| AppError::Internal("Timer mutex poisoned".to_string()))
    }

    pub fn start(&self, req: TimerStartRequest) -> Result<(TimerState, u64), AppError> {
        let target_secs = match req.mode {
            TimerMode::Stopwatch => None,
            TimerMode::Custom => {
                let secs = req
                    .duration_secs
                    .or_else(|| req.mode.default_duration_secs())
                    .unwrap_or(600);
                if secs == 0 {
                    return Err(AppError::Validation(
                        "Custom timer duration must be > 0 seconds".to_string(),
                    ));
                }
                Some(secs)
            }
            _ => req
                .duration_secs
                .or_else(|| req.mode.default_duration_secs()),
        };

        let now = unix_now()?;
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::Internal("Timer mutex poisoned".to_string()))?;
        guard.generation += 1;
        guard.started_at_unix = Some(now);
        guard.state = TimerState {
            mode: req.mode,
            status: TimerStatus::Running,
            elapsed_secs: 0,
            target_secs,
            label: req.label.and_then(|l| {
                let t = l.trim().to_string();
                if t.is_empty() {
                    None
                } else {
                    Some(t)
                }
            }),
        };
        Ok((guard.state.clone(), guard.generation))
    }

    pub fn pause(&self) -> Result<TimerState, AppError> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::Internal("Timer mutex poisoned".to_string()))?;
        if guard.state.status == TimerStatus::Running {
            guard.state.status = TimerStatus::Paused;
            guard.generation += 1;
        }
        Ok(guard.state.clone())
    }

    pub fn resume(&self) -> Result<(TimerState, Option<u64>), AppError> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::Internal("Timer mutex poisoned".to_string()))?;
        if guard.state.status == TimerStatus::Paused {
            guard.state.status = TimerStatus::Running;
            guard.generation += 1;
            return Ok((guard.state.clone(), Some(guard.generation)));
        }
        Ok((guard.state.clone(), None))
    }

    pub fn reset(&self) -> Result<TimerState, AppError> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::Internal("Timer mutex poisoned".to_string()))?;
        guard.generation += 1;
        guard.started_at_unix = None;
        guard.state.status = TimerStatus::Idle;
        guard.state.elapsed_secs = 0;
        Ok(guard.state.clone())
    }

    /// Advances one second if `expected_gen` still matches. Returns `(state, completed_session)`.
    pub fn tick_once(
        &self,
        expected_gen: u64,
    ) -> Result<Option<(TimerState, Option<NewTimerSession>)>, AppError> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::Internal("Timer mutex poisoned".to_string()))?;

        if guard.generation != expected_gen || guard.state.status != TimerStatus::Running {
            return Ok(None);
        }

        guard.state.elapsed_secs = guard.state.elapsed_secs.saturating_add(1);
        let mut completed_session = None;

        if let Some(target) = guard.state.target_secs {
            if guard.state.elapsed_secs >= target {
                guard.state.status = TimerStatus::Completed;
                guard.generation += 1;
                let ended = unix_now()?;
                let started = guard.started_at_unix.unwrap_or(ended);
                completed_session = Some(NewTimerSession {
                    mode: guard.state.mode,
                    label: guard.state.label.clone(),
                    target_secs: Some(target),
                    actual_secs: guard.state.elapsed_secs,
                    completed: true,
                    started_at_unix: started,
                    ended_at_unix: ended,
                });
            }
        }

        Ok(Some((guard.state.clone(), completed_session)))
    }

    pub fn spawn_tick_loop(&self, app: AppHandle, gen: u64) {
        let inner = Arc::clone(&self.inner);
        tauri::async_runtime::spawn(async move {
            let mut interval = tokio::time::interval(std::time::Duration::from_secs(1));
            interval.tick().await; // skip immediate first tick

            loop {
                interval.tick().await;
                let ctrl = TimerController {
                    inner: Arc::clone(&inner),
                };
                let Ok(Some((state, maybe_done))) = ctrl.tick_once(gen) else {
                    break;
                };

                let _ = app.emit("timer-tick", &state);

                if let Some(new_sess) = maybe_done {
                    let db = app.state::<DbState>();
                    if let Ok(saved) = db.insert_timer_session(&new_sess) {
                        let _ = app.emit("timer-completed", &saved);
                    }
                    let title = new_sess
                        .label
                        .clone()
                        .unwrap_or_else(|| "Tree Timer".to_string());
                    let _ = app
                        .notification()
                        .builder()
                        .title(title)
                        .body("Timer session complete.")
                        .show();
                    break;
                }
            }
        });
    }
}

pub struct NewTimerSession {
    pub mode: TimerMode,
    pub label: Option<String>,
    pub target_secs: Option<u32>,
    pub actual_secs: u32,
    pub completed: bool,
    pub started_at_unix: i64,
    pub ended_at_unix: i64,
}

fn unix_now() -> Result<i64, AppError> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| AppError::Internal(e.to_string()))?
        .as_secs() as i64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timer_start_pause_resume_complete_and_reset() {
        let ctrl = TimerController::new();
        let (st, gen1) = ctrl
            .start(TimerStartRequest {
                mode: TimerMode::Custom,
                duration_secs: Some(2),
                label: Some("Focus Sprint".to_string()),
            })
            .expect("start should succeed");
        assert_eq!(st.status, TimerStatus::Running);
        assert_eq!(st.target_secs, Some(2));

        let (st1, done1) = ctrl.tick_once(gen1).expect("tick 1").expect("active");
        assert_eq!(st1.elapsed_secs, 1);
        assert!(done1.is_none());

        let paused = ctrl.pause().expect("pause");
        assert_eq!(paused.status, TimerStatus::Paused);
        assert!(ctrl.tick_once(gen1).expect("stale gen").is_none());

        let (resumed, maybe_gen2) = ctrl.resume().expect("resume");
        assert_eq!(resumed.status, TimerStatus::Running);
        let gen2 = maybe_gen2.expect("new generation");

        let (st2, done2) = ctrl.tick_once(gen2).expect("tick 2").expect("active");
        assert_eq!(st2.status, TimerStatus::Completed);
        assert_eq!(st2.elapsed_secs, 2);
        let sess = done2.expect("completed session emitted");
        assert!(sess.completed);
        assert_eq!(sess.actual_secs, 2);

        let reset = ctrl.reset().expect("reset");
        assert_eq!(reset.status, TimerStatus::Idle);
        assert_eq!(reset.elapsed_secs, 0);
    }

    #[test]
    fn rejects_zero_second_custom_timer() {
        let ctrl = TimerController::new();
        let err = ctrl
            .start(TimerStartRequest {
                mode: TimerMode::Custom,
                duration_secs: Some(0),
                label: None,
            })
            .expect_err("0s timer must fail");
        assert!(matches!(err, AppError::Validation(_)));
    }
}
