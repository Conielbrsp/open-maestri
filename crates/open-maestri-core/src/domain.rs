use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u32 = 1;

pub const ENV_PIPE: &str = "OPEN_MAESTRI_PIPE";
pub const ENV_TERMINAL_ID: &str = "OPEN_MAESTRI_TERMINAL_ID";
pub const ENV_WORKSPACE_ID: &str = "OPEN_MAESTRI_WORKSPACE_ID";
pub const ENV_CLI: &str = "OPEN_MAESTRI_CLI";

pub type EntityId = String;
pub type IsoTimestamp = String;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CanvasPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CanvasSize {
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CanvasRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Viewport {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
}

impl Default for Viewport {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            zoom: 1.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: EntityId,
    pub name: String,
    pub root_path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub space: Option<String>,
    pub active_floor_id: EntityId,
    #[serde(default)]
    pub floor_ids: Vec<EntityId>,
    pub created_at: IsoTimestamp,
    pub updated_at: IsoTimestamp,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Floor {
    pub id: EntityId,
    pub workspace_id: EntityId,
    pub name: String,
    #[serde(default)]
    pub order: i32,
    #[serde(default)]
    pub viewport: Viewport,
    #[serde(default)]
    pub node_ids: Vec<EntityId>,
    #[serde(default)]
    pub band_ids: Vec<EntityId>,
    #[serde(default)]
    pub connection_ids: Vec<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub worktree_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    pub created_at: IsoTimestamp,
    pub updated_at: IsoTimestamp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum TerminalStatus {
    Starting,
    #[default]
    Idle,
    Busy,
    Waiting,
    Exited,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PortalKind {
    Web,
    Device,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum ConnectionKind {
    #[default]
    Agent,
    Note,
    Portal,
    Chain,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalNode {
    pub id: EntityId,
    pub workspace_id: EntityId,
    pub floor_id: EntityId,
    pub name: String,
    #[serde(default)]
    pub position: CanvasPoint,
    #[serde(default)]
    pub size: CanvasSize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub band_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub z_index: Option<i32>,
    pub created_at: IsoTimestamp,
    pub updated_at: IsoTimestamp,
    pub cwd: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shell: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub args: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent_kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(default)]
    pub status: TerminalStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pid: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
    #[serde(default = "default_cols")]
    pub cols: u16,
    #[serde(default = "default_rows")]
    pub rows: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pinned_name: Option<bool>,
}

fn default_cols() -> u16 {
    120
}

fn default_rows() -> u16 {
    32
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteNode {
    pub id: EntityId,
    pub workspace_id: EntityId,
    pub floor_id: EntityId,
    pub name: String,
    #[serde(default)]
    pub position: CanvasPoint,
    #[serde(default)]
    pub size: CanvasSize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub band_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub z_index: Option<i32>,
    pub created_at: IsoTimestamp,
    pub updated_at: IsoTimestamp,
    #[serde(default)]
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pinned_name: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub locked: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stack_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stack_order: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteStack {
    pub id: EntityId,
    pub workspace_id: EntityId,
    pub floor_id: EntityId,
    pub name: String,
    #[serde(default)]
    pub position: CanvasPoint,
    #[serde(default)]
    pub size: CanvasSize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub band_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub z_index: Option<i32>,
    pub created_at: IsoTimestamp,
    pub updated_at: IsoTimestamp,
    #[serde(default)]
    pub note_ids: Vec<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_note_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub collapsed: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortalNode {
    pub id: EntityId,
    pub workspace_id: EntityId,
    pub floor_id: EntityId,
    pub name: String,
    #[serde(default)]
    pub position: CanvasPoint,
    #[serde(default)]
    pub size: CanvasSize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub band_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub z_index: Option<i32>,
    pub created_at: IsoTimestamp,
    pub updated_at: IsoTimestamp,
    pub portal_kind: PortalKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub partition: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CanvasNode {
    Terminal(TerminalNode),
    Note(NoteNode),
    NoteStack(NoteStack),
    Portal(PortalNode),
}

impl CanvasNode {
    pub fn id(&self) -> &str {
        match self {
            CanvasNode::Terminal(n) => &n.id,
            CanvasNode::Note(n) => &n.id,
            CanvasNode::NoteStack(n) => &n.id,
            CanvasNode::Portal(n) => &n.id,
        }
    }

    pub fn name(&self) -> &str {
        match self {
            CanvasNode::Terminal(n) => &n.name,
            CanvasNode::Note(n) => &n.name,
            CanvasNode::NoteStack(n) => &n.name,
            CanvasNode::Portal(n) => &n.name,
        }
    }

    pub fn workspace_id(&self) -> &str {
        match self {
            CanvasNode::Terminal(n) => &n.workspace_id,
            CanvasNode::Note(n) => &n.workspace_id,
            CanvasNode::NoteStack(n) => &n.workspace_id,
            CanvasNode::Portal(n) => &n.workspace_id,
        }
    }

    pub fn floor_id(&self) -> &str {
        match self {
            CanvasNode::Terminal(n) => &n.floor_id,
            CanvasNode::Note(n) => &n.floor_id,
            CanvasNode::NoteStack(n) => &n.floor_id,
            CanvasNode::Portal(n) => &n.floor_id,
        }
    }

    pub fn position(&self) -> CanvasPoint {
        match self {
            CanvasNode::Terminal(n) => n.position,
            CanvasNode::Note(n) => n.position,
            CanvasNode::NoteStack(n) => n.position,
            CanvasNode::Portal(n) => n.position,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Band {
    pub id: EntityId,
    pub workspace_id: EntityId,
    pub floor_id: EntityId,
    pub name: String,
    pub bounds: CanvasRect,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    #[serde(default)]
    pub node_ids: Vec<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub collapsed: Option<bool>,
    pub created_at: IsoTimestamp,
    pub updated_at: IsoTimestamp,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    pub id: EntityId,
    pub workspace_id: EntityId,
    pub floor_id: EntityId,
    pub source_id: EntityId,
    pub target_id: EntityId,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_workspace_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target_workspace_id: Option<EntityId>,
    #[serde(default)]
    pub kind: ConnectionKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(default = "default_true")]
    pub bidirectional: bool,
    pub created_at: IsoTimestamp,
}

pub type Rope = Connection;

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SpatialSnapshot {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_workspace_id: Option<EntityId>,
    #[serde(default)]
    pub workspaces: Vec<Workspace>,
    #[serde(default)]
    pub floors: Vec<Floor>,
    #[serde(default)]
    pub nodes: Vec<CanvasNode>,
    #[serde(default)]
    pub bands: Vec<Band>,
    #[serde(default)]
    pub connections: Vec<Connection>,
}
