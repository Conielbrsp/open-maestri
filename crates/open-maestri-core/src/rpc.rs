use std::io::{self, BufRead, Write};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;

use crate::domain::{
    Band, CanvasNode, Connection, ConnectionKind, EntityId, Floor, IsoTimestamp, Workspace,
};

pub const DEFAULT_MAX_FRAME_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TransportKind {
    NamedPipe,
    UnixSocket,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<Value>,
}

impl RpcError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            details: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AskInFlight {
    pub ask_id: EntityId,
    pub from_terminal_id: EntityId,
    pub to_terminal_id: EntityId,
    pub started_at: IsoTimestamp,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prompt_preview: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NodePlacementHint {
    Left,
    Right,
    Above,
    Below,
    Auto,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum DaemonFrame {
    #[serde(rename_all = "camelCase")]
    Ready {
        protocol_version: u32,
        pid: u32,
        env_var_name: String,
        env_var_value: String,
        transport: TransportKind,
        #[serde(skip_serializing_if = "Option::is_none")]
        cli_path: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    State {
        #[serde(skip_serializing_if = "Option::is_none")]
        active_workspace_id: Option<EntityId>,
        #[serde(default)]
        workspaces: Vec<Workspace>,
        #[serde(default)]
        floors: Vec<Floor>,
        #[serde(default)]
        nodes: Vec<CanvasNode>,
        #[serde(default)]
        bands: Vec<Band>,
        #[serde(default)]
        connections: Vec<Connection>,
    },
    #[serde(rename_all = "camelCase")]
    RegistryUpdate {
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        upsert_workspaces: Vec<Workspace>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        remove_workspace_ids: Vec<EntityId>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        upsert_floors: Vec<Floor>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        remove_floor_ids: Vec<EntityId>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        upsert_nodes: Vec<CanvasNode>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        remove_node_ids: Vec<EntityId>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        upsert_bands: Vec<Band>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        remove_band_ids: Vec<EntityId>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        upsert_connections: Vec<Connection>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        remove_connection_ids: Vec<EntityId>,
    },
    #[serde(rename_all = "camelCase")]
    Query {
        request_id: EntityId,
        method: String,
        #[serde(default)]
        params: Value,
    },
    #[serde(rename_all = "camelCase")]
    QueryResult {
        request_id: EntityId,
        ok: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        data: Option<Value>,
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<RpcError>,
    },
    #[serde(rename_all = "camelCase")]
    DeliverPrompt {
        ask_id: EntityId,
        from_terminal_id: EntityId,
        from_name: String,
        to_terminal_id: EntityId,
        to_name: String,
        prompt: String,
        reply_expected: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        raw: Option<bool>,
    },
    #[serde(rename_all = "camelCase")]
    PtyWrite {
        terminal_id: EntityId,
        data: String,
        raw: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        source_terminal_id: Option<EntityId>,
    },
    #[serde(rename_all = "camelCase")]
    PtyOutput {
        terminal_id: EntityId,
        chunk: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        timestamp: Option<IsoTimestamp>,
        #[serde(skip_serializing_if = "Option::is_none")]
        sequence: Option<u64>,
    },
    #[serde(rename_all = "camelCase")]
    AsksInFlight {
        asks: Vec<AskInFlight>,
    },
    #[serde(rename_all = "camelCase")]
    Connect {
        #[serde(skip_serializing_if = "Option::is_none")]
        connection_id: Option<EntityId>,
        source_id: EntityId,
        target_id: EntityId,
        #[serde(skip_serializing_if = "Option::is_none")]
        workspace_id: Option<EntityId>,
        #[serde(skip_serializing_if = "Option::is_none")]
        floor_id: Option<EntityId>,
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
        source_id: Option<EntityId>,
        #[serde(skip_serializing_if = "Option::is_none")]
        target_id: Option<EntityId>,
    },
    #[serde(rename_all = "camelCase")]
    PlaceNode {
        node: CanvasNode,
        #[serde(skip_serializing_if = "Option::is_none")]
        anchor_node_id: Option<EntityId>,
        #[serde(skip_serializing_if = "Option::is_none")]
        placement: Option<NodePlacementHint>,
        #[serde(skip_serializing_if = "Option::is_none")]
        connect_to_anchor: Option<bool>,
    },
}

#[derive(Debug, Error)]
pub enum RpcFrameError {
    #[error("I/O error: {0}")]
    Io(#[from] io::Error),
    #[error("JSON serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("NDJSON frame size {size} exceeds limit {limit}")]
    FrameTooLarge { size: usize, limit: usize },
    #[error("Empty NDJSON frame")]
    EmptyFrame,
}

/// NDJSON framer for Main <-> Core Daemon stdio and CLI <-> Core Daemon pipes.
#[derive(Debug, Clone)]
pub struct RpcFramer {
    buffer: String,
    max_frame_bytes: usize,
}

impl Default for RpcFramer {
    fn default() -> Self {
        Self::new(DEFAULT_MAX_FRAME_BYTES)
    }
}

impl RpcFramer {
    pub fn new(max_frame_bytes: usize) -> Self {
        Self {
            buffer: String::new(),
            max_frame_bytes,
        }
    }

    pub fn encode_line<T: Serialize>(frame: &T) -> Result<String, RpcFrameError> {
        let mut line = serde_json::to_string(frame)?;
        line.push('\n');
        Ok(line)
    }

    pub fn write_frame<W: Write, T: Serialize>(
        writer: &mut W,
        frame: &T,
    ) -> Result<(), RpcFrameError> {
        let line = Self::encode_line(frame)?;
        writer.write_all(line.as_bytes())?;
        writer.flush()?;
        Ok(())
    }

    pub fn read_frame<R: BufRead, T: DeserializeOwned>(
        reader: &mut R,
        max_frame_bytes: usize,
    ) -> Result<Option<T>, RpcFrameError> {
        let mut line = String::new();
        loop {
            line.clear();
            let bytes = reader.read_line(&mut line)?;
            if bytes == 0 {
                return Ok(None);
            }
            if line.len() > max_frame_bytes {
                return Err(RpcFrameError::FrameTooLarge {
                    size: line.len(),
                    limit: max_frame_bytes,
                });
            }
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let parsed = serde_json::from_str(trimmed)?;
            return Ok(Some(parsed));
        }
    }

    pub fn push_chunk<T: DeserializeOwned>(
        &mut self,
        chunk: &str,
    ) -> Result<Vec<T>, RpcFrameError> {
        self.buffer.push_str(chunk);
        let mut frames = Vec::new();

        while let Some(idx) = self.buffer.find('\n') {
            let raw_line: String = self.buffer.drain(..=idx).collect();
            if raw_line.len() > self.max_frame_bytes {
                return Err(RpcFrameError::FrameTooLarge {
                    size: raw_line.len(),
                    limit: self.max_frame_bytes,
                });
            }
            let trimmed = raw_line.trim();
            if !trimmed.is_empty() {
                frames.push(serde_json::from_str(trimmed)?);
            }
        }

        if self.buffer.len() > self.max_frame_bytes {
            let size = self.buffer.len();
            self.buffer.clear();
            return Err(RpcFrameError::FrameTooLarge {
                size,
                limit: self.max_frame_bytes,
            });
        }

        Ok(frames)
    }

    pub fn pending(&self) -> &str {
        &self.buffer
    }
}

/// Decodes `--raw` CLI escape sequences (`\n`, `\r`, `\t`, `\e`, `\\`, `\xNN`).
pub fn decode_raw_escapes(input: &str) -> Result<String, String> {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();

    while let Some(ch) = chars.next() {
        if ch != '\\' {
            out.push(ch);
            continue;
        }
        match chars.next() {
            Some('n') => out.push('\n'),
            Some('r') => out.push('\r'),
            Some('t') => out.push('\t'),
            Some('e') => out.push('\x1b'),
            Some('\\') => out.push('\\'),
            Some('x') => {
                let h1 = chars
                    .next()
                    .ok_or_else(|| "Incomplete \\xNN escape sequence".to_string())?;
                let h2 = chars
                    .next()
                    .ok_or_else(|| "Incomplete \\xNN escape sequence".to_string())?;
                let hex = format!("{h1}{h2}");
                let byte = u8::from_str_radix(&hex, 16)
                    .map_err(|_| format!("Invalid hex escape \\x{hex}"))?;
                out.push(byte as char);
            }
            Some(other) => {
                out.push('\\');
                out.push(other);
            }
            None => out.push('\\'),
        }
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{CanvasPoint, CanvasSize, NoteNode, PROTOCOL_VERSION};
    use std::io::Cursor;

    #[test]
    fn round_trips_all_12_daemon_frames() {
        let note = CanvasNode::Note(NoteNode {
            id: "note-1".into(),
            workspace_id: "ws-1".into(),
            floor_id: "floor-1".into(),
            name: "Spec".into(),
            position: CanvasPoint { x: 10.0, y: 20.0 },
            size: CanvasSize {
                width: 300.0,
                height: 200.0,
            },
            color: Some("amber".into()),
            icon: None,
            band_id: None,
            z_index: Some(1),
            created_at: "2026-11-30T00:00:00Z".into(),
            updated_at: "2026-11-30T00:00:00Z".into(),
            content: "# Spec".into(),
            file_path: None,
            pinned_name: Some(true),
            locked: Some(false),
            stack_id: None,
            stack_order: None,
        });

        let frames = vec![
            DaemonFrame::Ready {
                protocol_version: PROTOCOL_VERSION,
                pid: 99,
                env_var_name: "OPEN_MAESTRI_PIPE".into(),
                env_var_value: r"\\.\pipe\open-maestri-test".into(),
                transport: TransportKind::NamedPipe,
                cli_path: Some("open-maestri.exe".into()),
            },
            DaemonFrame::State {
                active_workspace_id: Some("ws-1".into()),
                workspaces: vec![],
                floors: vec![],
                nodes: vec![note.clone()],
                bands: vec![],
                connections: vec![],
            },
            DaemonFrame::RegistryUpdate {
                upsert_workspaces: vec![],
                remove_workspace_ids: vec![],
                upsert_floors: vec![],
                remove_floor_ids: vec![],
                upsert_nodes: vec![note.clone()],
                remove_node_ids: vec!["old-node".into()],
                upsert_bands: vec![],
                remove_band_ids: vec![],
                upsert_connections: vec![],
                remove_connection_ids: vec![],
            },
            DaemonFrame::Query {
                request_id: "q-1".into(),
                method: "getState".into(),
                params: serde_json::json!({}),
            },
            DaemonFrame::QueryResult {
                request_id: "q-1".into(),
                ok: true,
                data: Some(serde_json::json!({"ok": true})),
                error: None,
            },
            DaemonFrame::DeliverPrompt {
                ask_id: "ask-1".into(),
                from_terminal_id: "t-1".into(),
                from_name: "A".into(),
                to_terminal_id: "t-2".into(),
                to_name: "B".into(),
                prompt: "hello".into(),
                reply_expected: true,
                raw: Some(false),
            },
            DaemonFrame::PtyWrite {
                terminal_id: "t-2".into(),
                data: "ls\n".into(),
                raw: true,
                source_terminal_id: Some("t-1".into()),
            },
            DaemonFrame::PtyOutput {
                terminal_id: "t-2".into(),
                chunk: "ok\r\n".into(),
                timestamp: Some("2026-11-30T00:00:01Z".into()),
                sequence: Some(1),
            },
            DaemonFrame::AsksInFlight {
                asks: vec![AskInFlight {
                    ask_id: "ask-1".into(),
                    from_terminal_id: "t-1".into(),
                    to_terminal_id: "t-2".into(),
                    started_at: "2026-11-30T00:00:01Z".into(),
                    prompt_preview: Some("hello".into()),
                }],
            },
            DaemonFrame::Connect {
                connection_id: Some("c-1".into()),
                source_id: "t-1".into(),
                target_id: "t-2".into(),
                workspace_id: Some("ws-1".into()),
                floor_id: Some("floor-1".into()),
                kind: Some(ConnectionKind::Agent),
                bidirectional: Some(true),
            },
            DaemonFrame::RopeCut {
                connection_id: Some("c-1".into()),
                source_id: None,
                target_id: None,
            },
            DaemonFrame::PlaceNode {
                node: note,
                anchor_node_id: Some("t-1".into()),
                placement: Some(NodePlacementHint::Left),
                connect_to_anchor: Some(true),
            },
        ];

        let mut wire = Vec::new();
        for frame in &frames {
            RpcFramer::write_frame(&mut wire, frame).unwrap();
        }

        let mut reader = Cursor::new(wire);
        let mut decoded = Vec::new();
        while let Some(frame) =
            RpcFramer::read_frame::<_, DaemonFrame>(&mut reader, DEFAULT_MAX_FRAME_BYTES).unwrap()
        {
            decoded.push(frame);
        }

        assert_eq!(decoded, frames);
    }

    #[test]
    fn chunked_push_handles_partial_ndjson() {
        let f1 = DaemonFrame::AsksInFlight { asks: vec![] };
        let f2 = DaemonFrame::RopeCut {
            connection_id: Some("conn-7".into()),
            source_id: None,
            target_id: None,
        };
        let combined = format!(
            "{}{}",
            RpcFramer::encode_line(&f1).unwrap(),
            RpcFramer::encode_line(&f2).unwrap()
        );
        let mid = combined.len() / 2;

        let mut framer = RpcFramer::default();
        let mut out = framer.push_chunk::<DaemonFrame>(&combined[..mid]).unwrap();
        out.extend(framer.push_chunk::<DaemonFrame>(&combined[mid..]).unwrap());
        assert_eq!(out, vec![f1, f2]);
        assert!(framer.pending().is_empty());
    }

    #[test]
    fn decodes_raw_escapes() {
        assert_eq!(decode_raw_escapes(r"2\n\t\e[A\x03").unwrap(), "2\n\t\x1b[A\x03");
    }
}
