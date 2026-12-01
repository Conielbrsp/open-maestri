use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::domain::{ConnectionKind, EntityId, PortalKind, TerminalStatus};
use crate::rpc::{RpcError, TransportKind};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum CliCommand {
    List,
    #[serde(rename_all = "camelCase")]
    Ask {
        target: String,
        prompt: String,
        #[serde(default)]
        raw: bool,
        #[serde(default = "default_true")]
        wait: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        timeout_ms: Option<u64>,
    },
    #[serde(rename_all = "camelCase")]
    AskBatch {
        targets: BTreeMap<String, String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        timeout_ms: Option<u64>,
    },
    #[serde(rename_all = "camelCase")]
    Check {
        target: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        lines: Option<usize>,
    },
    #[serde(rename_all = "camelCase")]
    NoteCreate {
        #[serde(skip_serializing_if = "Option::is_none")]
        content: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        name: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        stack: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        color: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    NoteRead {
        name: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        start_line: Option<usize>,
        #[serde(skip_serializing_if = "Option::is_none")]
        count: Option<usize>,
    },
    #[serde(rename_all = "camelCase")]
    NoteWrite {
        name: String,
        content: String,
    },
    #[serde(rename_all = "camelCase")]
    NoteEdit {
        name: String,
        old_text: String,
        new_text: String,
    },
    #[serde(rename_all = "camelCase")]
    NoteDelete {
        name: String,
        #[serde(default)]
        stack: bool,
    },
    #[serde(rename_all = "camelCase")]
    Connect {
        from: String,
        to: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        kind: Option<ConnectionKind>,
        #[serde(skip_serializing_if = "Option::is_none")]
        bidirectional: Option<bool>,
    },
    #[serde(rename_all = "camelCase")]
    RopeCut {
        #[serde(skip_serializing_if = "Option::is_none")]
        connection_id: Option<EntityId>,
        #[serde(skip_serializing_if = "Option::is_none")]
        from: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        to: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    Debug {
        #[serde(default)]
        env: BTreeMap<String, String>,
    },
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliRequestEnvelope {
    pub id: EntityId,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub caller_terminal_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub caller_workspace_id: Option<EntityId>,
    pub command: CliCommand,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliResponseEnvelope {
    pub id: EntityId,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<RpcError>,
}

impl CliResponseEnvelope {
    pub fn ok<T: Serialize>(id: impl Into<String>, data: &T) -> Self {
        Self {
            id: id.into(),
            ok: true,
            data: serde_json::to_value(data).ok(),
            error: None,
        }
    }

    pub fn err(id: impl Into<String>, code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            ok: false,
            data: None,
            error: Some(RpcError::new(code, message)),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CallerInfo {
    pub id: EntityId,
    pub name: String,
    pub workspace_id: EntityId,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workspace_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectedAgentInfo {
    pub id: EntityId,
    pub name: String,
    pub display_name: String,
    pub workspace_id: EntityId,
    pub status: TerminalStatus,
    pub cross_workspace: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectedNoteInfo {
    pub id: EntityId,
    pub name: String,
    pub locked: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stack_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stack_name: Option<String>,
    pub depth: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectedPortalInfo {
    pub id: EntityId,
    pub name: String,
    pub portal_kind: PortalKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliListResult {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub you: Option<CallerInfo>,
    pub agents: Vec<ConnectedAgentInfo>,
    pub notes: Vec<ConnectedNoteInfo>,
    pub portals: Vec<ConnectedPortalInfo>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliAskResult {
    pub ask_id: EntityId,
    pub target_id: EntityId,
    pub target_name: String,
    pub delivered: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolved_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliBatchAskItem {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliCheckResult {
    pub target_id: EntityId,
    pub target_name: String,
    pub status: TerminalStatus,
    pub lines: Vec<String>,
    pub output: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliNoteResult {
    pub id: EntityId,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub renamed_from: Option<String>,
    pub locked: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stack_id: Option<EntityId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_lines: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start_line: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliConnectResult {
    pub connection_id: EntityId,
    pub source_id: EntityId,
    pub source_name: String,
    pub target_id: EntityId,
    pub target_name: String,
    pub kind: ConnectionKind,
    pub bidirectional: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliDebugResult {
    pub daemon_pid: u32,
    pub protocol_version: u32,
    pub endpoint: String,
    pub transport: TransportKind,
    pub connected_nodes: usize,
    pub active_asks: usize,
    pub caller_recognized: bool,
}
