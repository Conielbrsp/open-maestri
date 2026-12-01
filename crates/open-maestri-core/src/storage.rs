use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::domain::{Band, CanvasNode, Connection, EntityId, Floor, IsoTimestamp, Workspace};

pub const STORAGE_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("I/O error: {0}")]
    Io(#[from] io::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFile {
    pub schema_version: u32,
    pub workspace: Workspace,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloorFile {
    pub schema_version: u32,
    pub floor: Floor,
    #[serde(default)]
    pub nodes: Vec<CanvasNode>,
    #[serde(default)]
    pub bands: Vec<Band>,
    #[serde(default)]
    pub connections: Vec<Connection>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteFrontmatter {
    pub id: EntityId,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pinned_name: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub locked: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stack_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<IsoTimestamp>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct NoteDocument {
    pub frontmatter: NoteFrontmatter,
    pub body: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum ThemeMode {
    #[default]
    System,
    Dark,
    Light,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalPreferences {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default_shell: Option<String>,
    pub font_family: String,
    pub font_size: u16,
    pub scrollback: u32,
    pub cursor_blink: bool,
}

impl Default for TerminalPreferences {
    fn default() -> Self {
        Self {
            default_shell: None,
            font_family: "JetBrains Mono, Consolas, monospace".into(),
            font_size: 13,
            scrollback: 5000,
            cursor_blink: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasPreferences {
    pub show_grid: bool,
    pub snap_to_grid: bool,
    pub grid_size: u16,
    pub show_minimap: bool,
    pub animate_ropes: bool,
}

impl Default for CanvasPreferences {
    fn default() -> Self {
        Self {
            show_grid: true,
            snap_to_grid: false,
            grid_size: 24,
            show_minimap: true,
            animate_ropes: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub schema_version: u32,
    pub theme: ThemeMode,
    pub locale: String,
    pub terminal: TerminalPreferences,
    pub canvas: CanvasPreferences,
    pub notifications_enabled: bool,
    #[serde(default)]
    pub keybindings: BTreeMap<String, String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            schema_version: STORAGE_SCHEMA_VERSION,
            theme: ThemeMode::System,
            locale: "en-US".into(),
            terminal: TerminalPreferences::default(),
            canvas: CanvasPreferences::default(),
            notifications_enabled: true,
            keybindings: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RoutineTrigger {
    Cron { expression: String },
    Interval { seconds: u64 },
    #[serde(rename_all = "camelCase")]
    Once { run_at: IsoTimestamp },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Routine {
    pub id: EntityId,
    pub workspace_id: EntityId,
    pub name: String,
    pub target_node_id: EntityId,
    pub prompt: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub raw: Option<bool>,
    pub trigger: RoutineTrigger,
    pub enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_run_at: Option<IsoTimestamp>,
    pub created_at: IsoTimestamp,
    pub updated_at: IsoTimestamp,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutinesFile {
    pub schema_version: u32,
    #[serde(default)]
    pub routines: Vec<Routine>,
}

pub fn serialize_note_markdown(doc: &NoteDocument) -> String {
    let fm = &doc.frontmatter;
    let mut lines = vec![
        "---".to_string(),
        format!("id: {}", serde_json::to_string(&fm.id).unwrap_or_default()),
        format!(
            "name: {}",
            serde_json::to_string(&fm.name).unwrap_or_default()
        ),
    ];
    if let Some(pinned) = fm.pinned_name {
        lines.push(format!("pinnedName: {pinned}"));
    }
    if let Some(locked) = fm.locked {
        lines.push(format!("locked: {locked}"));
    }
    if let Some(color) = &fm.color {
        lines.push(format!(
            "color: {}",
            serde_json::to_string(color).unwrap_or_default()
        ));
    }
    if let Some(stack_id) = &fm.stack_id {
        lines.push(format!(
            "stackId: {}",
            serde_json::to_string(stack_id).unwrap_or_default()
        ));
    }
    if let Some(updated_at) = &fm.updated_at {
        lines.push(format!(
            "updatedAt: {}",
            serde_json::to_string(updated_at).unwrap_or_default()
        ));
    }
    lines.push("---".to_string());
    lines.push(String::new());
    format!("{}{}", lines.join("\n"), doc.body)
}

pub fn parse_note_markdown(raw: &str, fallback_id: &str, fallback_name: &str) -> NoteDocument {
    let normalized = raw.replace("\r\n", "\n");
    let default_fm = NoteFrontmatter {
        id: fallback_id.to_string(),
        name: fallback_name.to_string(),
        pinned_name: None,
        locked: None,
        color: None,
        stack_id: None,
        updated_at: None,
    };

    if !normalized.starts_with("---\n") {
        return NoteDocument {
            frontmatter: default_fm,
            body: normalized,
        };
    }

    let Some(rel_end) = normalized[4..].find("\n---\n") else {
        return NoteDocument {
            frontmatter: default_fm,
            body: normalized,
        };
    };

    let header = &normalized[4..4 + rel_end];
    let after = &normalized[4 + rel_end + 5..];
    let body = after.strip_prefix('\n').unwrap_or(after).to_string();

    let mut fm = default_fm;
    for line in header.lines() {
        let Some((key, val)) = line.split_once(':') else {
            continue;
        };
        let key = key.trim();
        let val = val.trim();
        let unquote = |v: &str| -> String {
            serde_json::from_str::<String>(v).unwrap_or_else(|_| {
                v.trim_matches('\'').trim_matches('"').to_string()
            })
        };
        match key {
            "id" => fm.id = unquote(val),
            "name" => fm.name = unquote(val),
            "pinnedName" => fm.pinned_name = Some(val == "true"),
            "locked" => fm.locked = Some(val == "true"),
            "color" => fm.color = Some(unquote(val)),
            "stackId" => {
                fm.stack_id = if val == "null" {
                    None
                } else {
                    Some(unquote(val))
                };
            }
            "updatedAt" => fm.updated_at = Some(unquote(val)),
            _ => {}
        }
    }

    NoteDocument {
        frontmatter: fm,
        body,
    }
}

/// Clean JSON/Markdown local storage helper rooted at `<data-root>`.
#[derive(Debug, Clone)]
pub struct LocalStore {
    root: PathBuf,
}

impl LocalStore {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn settings_path(&self) -> PathBuf {
        self.root.join("app-settings.json")
    }

    pub fn workspace_path(&self, workspace_id: &str) -> PathBuf {
        self.root
            .join("workspaces")
            .join(workspace_id)
            .join("workspace.json")
    }

    pub fn routines_path(&self, workspace_id: &str) -> PathBuf {
        self.root
            .join("workspaces")
            .join(workspace_id)
            .join("routines.json")
    }

    pub fn floor_path(&self, workspace_id: &str, floor_id: &str) -> PathBuf {
        self.root
            .join("workspaces")
            .join(workspace_id)
            .join("floors")
            .join(floor_id)
            .join("floor.json")
    }

    pub fn note_path(&self, workspace_id: &str, floor_id: &str, note_id: &str) -> PathBuf {
        self.root
            .join("workspaces")
            .join(workspace_id)
            .join("floors")
            .join(floor_id)
            .join("notes")
            .join(format!("{note_id}.md"))
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), StorageError> {
        write_json_pretty(&self.settings_path(), settings)
    }

    pub fn load_settings(&self) -> Result<AppSettings, StorageError> {
        read_json(&self.settings_path())
    }

    pub fn save_workspace(&self, file: &WorkspaceFile) -> Result<(), StorageError> {
        write_json_pretty(&self.workspace_path(&file.workspace.id), file)
    }

    pub fn load_workspace(&self, workspace_id: &str) -> Result<WorkspaceFile, StorageError> {
        read_json(&self.workspace_path(workspace_id))
    }

    pub fn save_floor(&self, file: &FloorFile) -> Result<(), StorageError> {
        write_json_pretty(
            &self.floor_path(&file.floor.workspace_id, &file.floor.id),
            file,
        )
    }

    pub fn load_floor(&self, workspace_id: &str, floor_id: &str) -> Result<FloorFile, StorageError> {
        read_json(&self.floor_path(workspace_id, floor_id))
    }

    pub fn save_routines(
        &self,
        workspace_id: &str,
        file: &RoutinesFile,
    ) -> Result<(), StorageError> {
        write_json_pretty(&self.routines_path(workspace_id), file)
    }

    pub fn load_routines(&self, workspace_id: &str) -> Result<RoutinesFile, StorageError> {
        read_json(&self.routines_path(workspace_id))
    }

    pub fn save_note(
        &self,
        workspace_id: &str,
        floor_id: &str,
        doc: &NoteDocument,
    ) -> Result<PathBuf, StorageError> {
        let path = self.note_path(workspace_id, floor_id, &doc.frontmatter.id);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&path, serialize_note_markdown(doc))?;
        Ok(path)
    }

    pub fn load_note(
        &self,
        workspace_id: &str,
        floor_id: &str,
        note_id: &str,
    ) -> Result<NoteDocument, StorageError> {
        let path = self.note_path(workspace_id, floor_id, note_id);
        let raw = fs::read_to_string(path)?;
        Ok(parse_note_markdown(&raw, note_id, "Untitled"))
    }
}

fn write_json_pretty<T: Serialize>(path: &Path, value: &T) -> Result<(), StorageError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let bytes = serde_json::to_vec_pretty(value)?;
    fs::write(path, bytes)?;
    Ok(())
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<T, StorageError> {
    let bytes = fs::read(path)?;
    Ok(serde_json::from_slice(&bytes)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{Viewport, Workspace};
    use std::time::{SystemTime, UNIX_EPOCH};

    struct TestTempDir(PathBuf);

    impl TestTempDir {
        fn new() -> Self {
            let nanos = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let dir = std::env::temp_dir().join(format!(
                "open-maestri-storage-test-{}-{nanos}",
                std::process::id()
            ));
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TestTempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn persists_workspace_floor_note_settings_and_routines() {
        let dir = TestTempDir::new();
        let store = LocalStore::new(dir.path());

        let settings = AppSettings::default();
        store.save_settings(&settings).unwrap();
        assert_eq!(store.load_settings().unwrap(), settings);

        let ws = WorkspaceFile {
            schema_version: STORAGE_SCHEMA_VERSION,
            workspace: Workspace {
                id: "ws-1".into(),
                name: "Open-maestri".into(),
                root_path: r"C:\Users\danie\open-maestri".into(),
                space: Some("Core".into()),
                active_floor_id: "floor-1".into(),
                floor_ids: vec!["floor-1".into()],
                created_at: "2026-11-30T00:00:00Z".into(),
                updated_at: "2026-11-30T00:00:00Z".into(),
            },
        };
        store.save_workspace(&ws).unwrap();
        assert_eq!(store.load_workspace("ws-1").unwrap(), ws);

        let floor = FloorFile {
            schema_version: STORAGE_SCHEMA_VERSION,
            floor: Floor {
                id: "floor-1".into(),
                workspace_id: "ws-1".into(),
                name: "Main".into(),
                order: 0,
                viewport: Viewport::default(),
                node_ids: vec![],
                band_ids: vec![],
                connection_ids: vec![],
                worktree_path: None,
                branch: Some("main".into()),
                status: None,
                created_at: "2026-11-30T00:00:00Z".into(),
                updated_at: "2026-11-30T00:00:00Z".into(),
            },
            nodes: vec![],
            bands: vec![],
            connections: vec![],
        };
        store.save_floor(&floor).unwrap();
        assert_eq!(store.load_floor("ws-1", "floor-1").unwrap(), floor);

        let note = NoteDocument {
            frontmatter: NoteFrontmatter {
                id: "note-1".into(),
                name: "Protocol Notes".into(),
                pinned_name: Some(true),
                locked: Some(false),
                color: Some("emerald".into()),
                stack_id: None,
                updated_at: Some("2026-11-30T00:00:00Z".into()),
            },
            body: "# Protocol\n\nNDJSON over stdio.\n".into(),
        };
        store.save_note("ws-1", "floor-1", &note).unwrap();
        assert_eq!(store.load_note("ws-1", "floor-1", "note-1").unwrap(), note);

        let routines = RoutinesFile {
            schema_version: STORAGE_SCHEMA_VERSION,
            routines: vec![Routine {
                id: "r-1".into(),
                workspace_id: "ws-1".into(),
                name: "Health Check".into(),
                target_node_id: "term-1".into(),
                prompt: "cargo test".into(),
                raw: Some(false),
                trigger: RoutineTrigger::Interval { seconds: 300 },
                enabled: true,
                last_run_at: None,
                created_at: "2026-11-30T00:00:00Z".into(),
                updated_at: "2026-11-30T00:00:00Z".into(),
            }],
        };
        store.save_routines("ws-1", &routines).unwrap();
        assert_eq!(store.load_routines("ws-1").unwrap(), routines);
    }
}
