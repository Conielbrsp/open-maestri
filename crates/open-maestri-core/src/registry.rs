use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::cli_proto::{
    CallerInfo, CliConnectResult, CliListResult, CliNoteResult, ConnectedAgentInfo,
    ConnectedNoteInfo, ConnectedPortalInfo,
};
use crate::domain::{
    Band, CanvasNode, CanvasPoint, CanvasSize, Connection, ConnectionKind, Floor, NoteNode,
    NoteStack, TerminalNode, Workspace,
};

const MAX_PTY_BUFFER_LINES: usize = 2000;

static ID_COUNTER: AtomicU64 = AtomicU64::new(1);

pub fn next_id(prefix: &str) -> String {
    let n = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{n}")
}

pub fn now_iso_utc() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("epoch-{secs}")
}

#[derive(Debug, Default)]
struct TerminalOutputBuffer {
    lines: VecDeque<String>,
    partial: String,
}

impl TerminalOutputBuffer {
    fn push_chunk(&mut self, chunk: &str) {
        let normalized = chunk.replace("\r\n", "\n").replace('\r', "\n");
        let mut parts = normalized.split('\n').peekable();
        while let Some(part) = parts.next() {
            if parts.peek().is_some() {
                self.partial.push_str(part);
                let completed = std::mem::take(&mut self.partial);
                self.lines.push_back(completed);
                while self.lines.len() > MAX_PTY_BUFFER_LINES {
                    self.lines.pop_front();
                }
            } else {
                self.partial.push_str(part);
            }
        }
    }

    fn tail(&self, max_lines: usize) -> Vec<String> {
        let mut all: Vec<String> = self.lines.iter().cloned().collect();
        if !self.partial.is_empty() {
            all.push(self.partial.clone());
        }
        if all.len() > max_lines {
            all.split_off(all.len() - max_lines)
        } else {
            all
        }
    }
}

#[derive(Debug, Default)]
pub struct SpatialRegistry {
    pub active_workspace_id: Option<String>,
    pub workspaces: BTreeMap<String, Workspace>,
    pub floors: BTreeMap<String, Floor>,
    pub nodes: BTreeMap<String, CanvasNode>,
    pub bands: BTreeMap<String, Band>,
    pub connections: BTreeMap<String, Connection>,
    pty_buffers: HashMap<String, TerminalOutputBuffer>,
}

impl SpatialRegistry {
    pub fn apply_state(
        &mut self,
        active_workspace_id: Option<String>,
        workspaces: Vec<Workspace>,
        floors: Vec<Floor>,
        nodes: Vec<CanvasNode>,
        bands: Vec<Band>,
        connections: Vec<Connection>,
    ) {
        self.active_workspace_id = active_workspace_id;
        self.workspaces.clear();
        for w in workspaces {
            self.workspaces.insert(w.id.clone(), w);
        }
        self.floors.clear();
        for f in floors {
            self.floors.insert(f.id.clone(), f);
        }
        self.nodes.clear();
        for n in nodes {
            self.nodes.insert(n.id().to_string(), n);
        }
        self.bands.clear();
        for b in bands {
            self.bands.insert(b.id.clone(), b);
        }
        self.connections.clear();
        for c in connections {
            self.connections.insert(c.id.clone(), c);
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn apply_update(
        &mut self,
        upsert_workspaces: Vec<Workspace>,
        remove_workspace_ids: Vec<String>,
        upsert_floors: Vec<Floor>,
        remove_floor_ids: Vec<String>,
        upsert_nodes: Vec<CanvasNode>,
        remove_node_ids: Vec<String>,
        upsert_bands: Vec<Band>,
        remove_band_ids: Vec<String>,
        upsert_connections: Vec<Connection>,
        remove_connection_ids: Vec<String>,
    ) {
        for id in remove_workspace_ids {
            self.workspaces.remove(&id);
        }
        for w in upsert_workspaces {
            self.workspaces.insert(w.id.clone(), w);
        }
        for id in remove_floor_ids {
            self.floors.remove(&id);
        }
        for f in upsert_floors {
            self.floors.insert(f.id.clone(), f);
        }
        for id in remove_node_ids {
            self.nodes.remove(&id);
            self.pty_buffers.remove(&id);
            self.connections
                .retain(|_, c| c.source_id != id && c.target_id != id);
        }
        for n in upsert_nodes {
            self.nodes.insert(n.id().to_string(), n);
        }
        for id in remove_band_ids {
            self.bands.remove(&id);
        }
        for b in upsert_bands {
            self.bands.insert(b.id.clone(), b);
        }
        for id in remove_connection_ids {
            self.connections.remove(&id);
        }
        for c in upsert_connections {
            self.connections.insert(c.id.clone(), c);
        }
    }

    pub fn push_pty_output(&mut self, terminal_id: &str, chunk: &str) {
        self.pty_buffers
            .entry(terminal_id.to_string())
            .or_default()
            .push_chunk(chunk);
    }

    pub fn read_pty_tail(&self, terminal_id: &str, lines: usize) -> Vec<String> {
        self.pty_buffers
            .get(terminal_id)
            .map(|b| b.tail(lines))
            .unwrap_or_default()
    }

    pub fn neighbors(&self, node_id: &str) -> Vec<String> {
        let mut out = Vec::new();
        for conn in self.connections.values() {
            if conn.source_id == node_id {
                out.push(conn.target_id.clone());
            } else if conn.bidirectional && conn.target_id == node_id {
                out.push(conn.source_id.clone());
            }
        }
        out.sort();
        out.dedup();
        out
    }

    fn workspace_name(&self, workspace_id: &str) -> Option<String> {
        self.workspaces.get(workspace_id).map(|w| w.name.clone())
    }

    pub fn format_agent_display_name(
        &self,
        caller_workspace_id: Option<&str>,
        agent: &TerminalNode,
    ) -> (String, bool) {
        let cross = caller_workspace_id
            .map(|cw| cw != agent.workspace_id)
            .unwrap_or(false);
        if cross {
            let ws_name = self
                .workspace_name(&agent.workspace_id)
                .unwrap_or_else(|| agent.workspace_id.clone());
            (format!("{} @ {}", agent.name, ws_name), true)
        } else {
            (agent.name.clone(), false)
        }
    }

    pub fn list_for_caller(
        &self,
        caller_terminal_id: Option<&str>,
        caller_workspace_id: Option<&str>,
    ) -> CliListResult {
        let caller_node = caller_terminal_id.and_then(|id| match self.nodes.get(id) {
            Some(CanvasNode::Terminal(t)) => Some(t),
            _ => None,
        });

        let effective_ws = caller_node
            .map(|t| t.workspace_id.as_str())
            .or(caller_workspace_id)
            .or(self.active_workspace_id.as_deref());

        let you = caller_node.map(|t| CallerInfo {
            id: t.id.clone(),
            name: t.name.clone(),
            workspace_id: t.workspace_id.clone(),
            workspace_name: self.workspace_name(&t.workspace_id),
        });

        let mut agents = Vec::new();
        let mut notes = Vec::new();
        let mut portals = Vec::new();

        if let Some(cid) = caller_terminal_id {
            let direct = self.neighbors(cid);
            let mut visited_notes: HashSet<String> = HashSet::new();
            let mut note_queue: VecDeque<(String, usize)> = VecDeque::new();

            for nid in direct {
                match self.nodes.get(&nid) {
                    Some(CanvasNode::Terminal(t)) => {
                        let (display_name, cross_workspace) =
                            self.format_agent_display_name(effective_ws, t);
                        agents.push(ConnectedAgentInfo {
                            id: t.id.clone(),
                            name: t.name.clone(),
                            display_name,
                            workspace_id: t.workspace_id.clone(),
                            status: t.status,
                            cross_workspace,
                        });
                    }
                    Some(CanvasNode::Note(n)) => {
                        if visited_notes.insert(n.id.clone()) {
                            note_queue.push_back((n.id.clone(), 0));
                        }
                    }
                    Some(CanvasNode::NoteStack(s)) => {
                        for note_id in &s.note_ids {
                            if visited_notes.insert(note_id.clone()) {
                                note_queue.push_back((note_id.clone(), 0));
                            }
                        }
                    }
                    Some(CanvasNode::Portal(p)) => {
                        portals.push(ConnectedPortalInfo {
                            id: p.id.clone(),
                            name: p.name.clone(),
                            portal_kind: p.portal_kind,
                            url: p.url.clone(),
                        });
                    }
                    None => {}
                }
            }

            // BFS across chained notes.
            while let Some((note_id, depth)) = note_queue.pop_front() {
                if let Some(CanvasNode::Note(n)) = self.nodes.get(&note_id) {
                    let stack_name = n.stack_id.as_deref().and_then(|sid| match self.nodes.get(sid) {
                        Some(CanvasNode::NoteStack(s)) => Some(s.name.clone()),
                        _ => None,
                    });
                    notes.push(ConnectedNoteInfo {
                        id: n.id.clone(),
                        name: n.name.clone(),
                        locked: n.locked.unwrap_or(false),
                        stack_id: n.stack_id.clone(),
                        stack_name,
                        depth,
                    });
                    for next_id in self.neighbors(&note_id) {
                        if let Some(CanvasNode::Note(next_note)) = self.nodes.get(&next_id) {
                            if visited_notes.insert(next_note.id.clone()) {
                                note_queue.push_back((next_note.id.clone(), depth + 1));
                            }
                        }
                    }
                }
            }
        } else {
            // Anonymous/outside-PTY caller: expose all nodes in active workspace for inspection.
            for node in self.nodes.values() {
                match node {
                    CanvasNode::Terminal(t) => {
                        let (display_name, cross_workspace) =
                            self.format_agent_display_name(effective_ws, t);
                        agents.push(ConnectedAgentInfo {
                            id: t.id.clone(),
                            name: t.name.clone(),
                            display_name,
                            workspace_id: t.workspace_id.clone(),
                            status: t.status,
                            cross_workspace,
                        });
                    }
                    CanvasNode::Note(n) => {
                        let stack_name = n.stack_id.as_deref().and_then(|sid| match self.nodes.get(sid) {
                            Some(CanvasNode::NoteStack(s)) => Some(s.name.clone()),
                            _ => None,
                        });
                        notes.push(ConnectedNoteInfo {
                            id: n.id.clone(),
                            name: n.name.clone(),
                            locked: n.locked.unwrap_or(false),
                            stack_id: n.stack_id.clone(),
                            stack_name,
                            depth: 0,
                        });
                    }
                    CanvasNode::Portal(p) => {
                        portals.push(ConnectedPortalInfo {
                            id: p.id.clone(),
                            name: p.name.clone(),
                            portal_kind: p.portal_kind,
                            url: p.url.clone(),
                        });
                    }
                    CanvasNode::NoteStack(_) => {}
                }
            }
        }

        CliListResult {
            you,
            agents,
            notes,
            portals,
        }
    }

    pub fn resolve_connected_agent(
        &self,
        caller_terminal_id: Option<&str>,
        caller_workspace_id: Option<&str>,
        target: &str,
    ) -> Result<&TerminalNode, String> {
        let list = self.list_for_caller(caller_terminal_id, caller_workspace_id);
        for candidate in &list.agents {
            if candidate.display_name == target
                || candidate.name == target
                || candidate.id == target
            {
                if let Some(CanvasNode::Terminal(t)) = self.nodes.get(&candidate.id) {
                    return Ok(t);
                }
            }
        }
        Err(format!("Connected agent not found: '{target}'"))
    }

    pub fn resolve_any_node(&self, query: &str) -> Result<&CanvasNode, String> {
        if let Some(node) = self.nodes.get(query) {
            return Ok(node);
        }
        for node in self.nodes.values() {
            if node.name() == query {
                return Ok(node);
            }
        }
        Err(format!("Node not found: '{query}'"))
    }

    pub fn resolve_connected_note_id(
        &self,
        caller_terminal_id: Option<&str>,
        caller_workspace_id: Option<&str>,
        query: &str,
    ) -> Result<String, String> {
        let list = self.list_for_caller(caller_terminal_id, caller_workspace_id);
        for note in &list.notes {
            if note.name == query || note.id == query {
                return Ok(note.id.clone());
            }
        }
        Err(format!("Connected note not found: '{query}'"))
    }

    fn alloc_node_id(&self, prefix: &str) -> String {
        loop {
            let candidate = next_id(prefix);
            if !self.nodes.contains_key(&candidate) {
                return candidate;
            }
        }
    }

    fn alloc_connection_id(&self) -> String {
        loop {
            let candidate = next_id("conn");
            if !self.connections.contains_key(&candidate) {
                return candidate;
            }
        }
    }

    pub fn create_note(
        &mut self,
        caller_terminal_id: Option<&str>,
        caller_workspace_id: Option<&str>,
        content: Option<String>,
        name: Option<String>,
        stack: Option<String>,
        color: Option<String>,
    ) -> Result<(NoteNode, Option<NoteStack>, Option<Connection>), String> {
        let anchor = caller_terminal_id.and_then(|id| self.nodes.get(id)).cloned();
        let workspace_id = anchor
            .as_ref()
            .map(|n| n.workspace_id().to_string())
            .or_else(|| caller_workspace_id.map(str::to_string))
            .or_else(|| self.active_workspace_id.clone())
            .unwrap_or_else(|| "default-workspace".into());
        let floor_id = anchor
            .as_ref()
            .map(|n| n.floor_id().to_string())
            .or_else(|| {
                self.workspaces
                    .get(&workspace_id)
                    .map(|w| w.active_floor_id.clone())
            })
            .unwrap_or_else(|| "default-floor".into());

        let body = content.unwrap_or_default();
        let pinned_name = name.is_some();
        let desired_name = name.unwrap_or_else(|| derive_note_name(&body));
        let assigned_name = self.ensure_unique_note_name(&desired_name);
        let now = now_iso_utc();
        let note_id = self.alloc_node_id("note");

        let position = anchor
            .as_ref()
            .map(|a| CanvasPoint {
                x: a.position().x - 360.0,
                y: a.position().y,
            })
            .unwrap_or(CanvasPoint { x: 80.0, y: 80.0 });

        let mut created_stack: Option<NoteStack> = None;
        let stack_id = if let Some(stack_name) = stack {
            let existing = self.nodes.values().find_map(|n| match n {
                CanvasNode::NoteStack(s) if s.name == stack_name || s.id == stack_name => {
                    Some(s.id.clone())
                }
                _ => None,
            });
            if let Some(sid) = existing {
                if let Some(CanvasNode::NoteStack(s)) = self.nodes.get_mut(&sid) {
                    s.note_ids.push(note_id.clone());
                    s.active_note_id = Some(note_id.clone());
                    s.updated_at = now.clone();
                }
                Some(sid)
            } else {
                let sid = self.alloc_node_id("stack");
                let new_stack = NoteStack {
                    id: sid.clone(),
                    workspace_id: workspace_id.clone(),
                    floor_id: floor_id.clone(),
                    name: stack_name,
                    position,
                    size: CanvasSize {
                        width: 340.0,
                        height: 280.0,
                    },
                    color: color.clone(),
                    icon: None,
                    band_id: None,
                    z_index: None,
                    created_at: now.clone(),
                    updated_at: now.clone(),
                    note_ids: vec![note_id.clone()],
                    active_note_id: Some(note_id.clone()),
                    collapsed: Some(false),
                };
                self.nodes
                    .insert(sid.clone(), CanvasNode::NoteStack(new_stack.clone()));
                created_stack = Some(new_stack);
                Some(sid)
            }
        } else {
            None
        };

        let note = NoteNode {
            id: note_id.clone(),
            workspace_id: workspace_id.clone(),
            floor_id: floor_id.clone(),
            name: assigned_name,
            position,
            size: CanvasSize {
                width: 320.0,
                height: 260.0,
            },
            color,
            icon: None,
            band_id: None,
            z_index: None,
            created_at: now.clone(),
            updated_at: now.clone(),
            content: body,
            file_path: None,
            pinned_name: Some(pinned_name),
            locked: Some(false),
            stack_id: stack_id.clone(),
            stack_order: None,
        };

        self.nodes
            .insert(note_id.clone(), CanvasNode::Note(note.clone()));

        let connection = if let Some(cid) = caller_terminal_id {
            let target_id = stack_id.clone().unwrap_or_else(|| note_id.clone());
            let already_connected = self.connections.values().any(|c| {
                (c.source_id == cid && c.target_id == target_id)
                    || (c.bidirectional && c.source_id == target_id && c.target_id == cid)
            });
            if already_connected {
                None
            } else {
                let conn = Connection {
                    id: self.alloc_connection_id(),
                    workspace_id,
                    floor_id,
                    source_id: cid.to_string(),
                    target_id,
                    source_workspace_id: None,
                    target_workspace_id: None,
                    kind: ConnectionKind::Note,
                    label: None,
                    bidirectional: true,
                    created_at: now,
                };
                self.connections.insert(conn.id.clone(), conn.clone());
                Some(conn)
            }
        } else {
            None
        };

        Ok((note, created_stack, connection))
    }

    pub fn read_note(
        &self,
        caller_terminal_id: Option<&str>,
        caller_workspace_id: Option<&str>,
        name: &str,
        start_line: Option<usize>,
        count: Option<usize>,
    ) -> Result<CliNoteResult, String> {
        let note_id = self.resolve_connected_note_id(caller_terminal_id, caller_workspace_id, name)?;
        let Some(CanvasNode::Note(note)) = self.nodes.get(&note_id) else {
            return Err(format!("Note not found: '{name}'"));
        };

        let all_lines: Vec<&str> = note.content.lines().collect();
        let total_lines = all_lines.len();
        let start = start_line.unwrap_or(1).max(1);
        let start_idx = start.saturating_sub(1).min(total_lines);
        let end_idx = match count {
            Some(c) => (start_idx + c).min(total_lines),
            None => total_lines,
        };

        let numbered = all_lines[start_idx..end_idx]
            .iter()
            .enumerate()
            .map(|(i, line)| format!("{}: {}", start_idx + i + 1, line))
            .collect::<Vec<_>>()
            .join("\n");

        Ok(CliNoteResult {
            id: note.id.clone(),
            name: note.name.clone(),
            renamed_from: None,
            locked: note.locked.unwrap_or(false),
            stack_id: note.stack_id.clone(),
            content: Some(numbered),
            total_lines: Some(total_lines),
            start_line: Some(start),
        })
    }

    pub fn write_note(
        &mut self,
        caller_terminal_id: Option<&str>,
        caller_workspace_id: Option<&str>,
        name: &str,
        content: String,
    ) -> Result<CliNoteResult, String> {
        let note_id = self.resolve_connected_note_id(caller_terminal_id, caller_workspace_id, name)?;
        let (is_locked, is_pinned, old_name) = match self.nodes.get(&note_id) {
            Some(CanvasNode::Note(n)) => (
                n.locked.unwrap_or(false),
                n.pinned_name.unwrap_or(false),
                n.name.clone(),
            ),
            _ => return Err(format!("Note not found: '{name}'")),
        };

        if is_locked {
            return Err(format!("Note '{old_name}' is locked (read-only)"));
        }

        let new_name = if !is_pinned {
            let derived = derive_note_name(&content);
            if derived != old_name {
                Some(self.ensure_unique_note_name_except(&derived, &note_id))
            } else {
                None
            }
        } else {
            None
        };

        let now = now_iso_utc();
        let Some(CanvasNode::Note(note)) = self.nodes.get_mut(&note_id) else {
            return Err(format!("Note not found: '{name}'"));
        };
        note.content = content;
        note.updated_at = now;
        let renamed_from = if let Some(nn) = new_name {
            let prev = std::mem::replace(&mut note.name, nn);
            Some(prev)
        } else {
            None
        };

        Ok(CliNoteResult {
            id: note.id.clone(),
            name: note.name.clone(),
            renamed_from,
            locked: false,
            stack_id: note.stack_id.clone(),
            content: Some(note.content.clone()),
            total_lines: Some(note.content.lines().count()),
            start_line: Some(1),
        })
    }

    pub fn edit_note(
        &mut self,
        caller_terminal_id: Option<&str>,
        caller_workspace_id: Option<&str>,
        name: &str,
        old_text: &str,
        new_text: &str,
    ) -> Result<CliNoteResult, String> {
        let note_id = self.resolve_connected_note_id(caller_terminal_id, caller_workspace_id, name)?;
        let current_content = match self.nodes.get(&note_id) {
            Some(CanvasNode::Note(n)) => {
                if n.locked.unwrap_or(false) {
                    return Err(format!("Note '{}' is locked (read-only)", n.name));
                }
                if !n.content.contains(old_text) {
                    return Err(format!("Target text not found in note '{}'", n.name));
                }
                n.content.replacen(old_text, new_text, 1)
            }
            _ => return Err(format!("Note not found: '{name}'")),
        };

        self.write_note(caller_terminal_id, caller_workspace_id, &note_id, current_content)
    }

    pub fn delete_note(
        &mut self,
        caller_terminal_id: Option<&str>,
        caller_workspace_id: Option<&str>,
        name: &str,
        delete_stack: bool,
    ) -> Result<Vec<String>, String> {
        if delete_stack {
            let stack_id = self
                .nodes
                .values()
                .find_map(|n| match n {
                    CanvasNode::NoteStack(s) if s.name == name || s.id == name => {
                        Some(s.id.clone())
                    }
                    _ => None,
                })
                .ok_or_else(|| format!("Note stack not found: '{name}'"))?;

            let mut removed = vec![stack_id.clone()];
            if let Some(CanvasNode::NoteStack(stack)) = self.nodes.remove(&stack_id) {
                for note_id in stack.note_ids {
                    self.nodes.remove(&note_id);
                    removed.push(note_id);
                }
            }
            self.connections
                .retain(|_, c| !removed.contains(&c.source_id) && !removed.contains(&c.target_id));
            return Ok(removed);
        }

        let note_id = self.resolve_connected_note_id(caller_terminal_id, caller_workspace_id, name)?;
        let removed_note = match self.nodes.remove(&note_id) {
            Some(CanvasNode::Note(n)) => n,
            _ => return Err(format!("Note not found: '{name}'")),
        };

        if let Some(sid) = removed_note.stack_id {
            if let Some(CanvasNode::NoteStack(stack)) = self.nodes.get_mut(&sid) {
                stack.note_ids.retain(|id| id != &note_id);
                if stack.active_note_id.as_deref() == Some(note_id.as_str()) {
                    stack.active_note_id = stack.note_ids.first().cloned();
                }
            }
        }
        self.connections
            .retain(|_, c| c.source_id != note_id && c.target_id != note_id);
        Ok(vec![note_id])
    }

    pub fn connect_nodes(
        &mut self,
        from: &str,
        to: &str,
        kind: Option<ConnectionKind>,
        bidirectional: Option<bool>,
    ) -> Result<(Connection, CliConnectResult), String> {
        let source = self.resolve_any_node(from)?.clone();
        let target = self.resolve_any_node(to)?.clone();
        if source.id() == target.id() {
            return Err("Cannot connect a node to itself".into());
        }

        let inferred_kind = kind.unwrap_or_else(|| match (&source, &target) {
            (CanvasNode::Note(_), CanvasNode::Note(_)) => ConnectionKind::Chain,
            (_, CanvasNode::Note(_))
            | (CanvasNode::Note(_), _)
            | (_, CanvasNode::NoteStack(_))
            | (CanvasNode::NoteStack(_), _) => ConnectionKind::Note,
            (_, CanvasNode::Portal(_)) | (CanvasNode::Portal(_), _) => ConnectionKind::Portal,
            _ => ConnectionKind::Agent,
        });

        let bidir = bidirectional.unwrap_or(true);
        let conn = Connection {
            id: self.alloc_connection_id(),
            workspace_id: source.workspace_id().to_string(),
            floor_id: source.floor_id().to_string(),
            source_id: source.id().to_string(),
            target_id: target.id().to_string(),
            source_workspace_id: Some(source.workspace_id().to_string()),
            target_workspace_id: Some(target.workspace_id().to_string()),
            kind: inferred_kind,
            label: None,
            bidirectional: bidir,
            created_at: now_iso_utc(),
        };

        self.connections.insert(conn.id.clone(), conn.clone());
        let summary = CliConnectResult {
            connection_id: conn.id.clone(),
            source_id: source.id().to_string(),
            source_name: source.name().to_string(),
            target_id: target.id().to_string(),
            target_name: target.name().to_string(),
            kind: inferred_kind,
            bidirectional: bidir,
        };
        Ok((conn, summary))
    }

    pub fn cut_rope(
        &mut self,
        connection_id: Option<&str>,
        from: Option<&str>,
        to: Option<&str>,
    ) -> Vec<String> {
        let mut removed = Vec::new();
        if let Some(cid) = connection_id {
            if self.connections.remove(cid).is_some() {
                removed.push(cid.to_string());
            }
            return removed;
        }
        if let (Some(f), Some(t)) = (from, to) {
            let f_id = self
                .resolve_any_node(f)
                .map(|n| n.id().to_string())
                .unwrap_or_else(|_| f.to_string());
            let t_id = self
                .resolve_any_node(t)
                .map(|n| n.id().to_string())
                .unwrap_or_else(|_| t.to_string());
            self.connections.retain(|id, c| {
                let matches = (c.source_id == f_id && c.target_id == t_id)
                    || (c.source_id == t_id && c.target_id == f_id);
                if matches {
                    removed.push(id.clone());
                }
                !matches
            });
        }
        removed
    }

    fn ensure_unique_note_name(&self, desired: &str) -> String {
        self.ensure_unique_note_name_except(desired, "")
    }

    fn ensure_unique_note_name_except(&self, desired: &str, ignore_id: &str) -> String {
        let taken = |candidate: &str| {
            self.nodes.values().any(|n| match n {
                CanvasNode::Note(note) => note.id != ignore_id && note.name == candidate,
                _ => false,
            })
        };
        if !taken(desired) {
            return desired.to_string();
        }
        let mut idx = 2usize;
        loop {
            let candidate = format!("{desired} ({idx})");
            if !taken(&candidate) {
                return candidate;
            }
            idx += 1;
        }
    }
}

fn derive_note_name(content: &str) -> String {
    let first = content
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(|line| line.trim_start_matches('#').trim())
        .unwrap_or("");
    if first.is_empty() {
        "untitled".to_string()
    } else {
        first.chars().take(48).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{TerminalNode, TerminalStatus};

    fn sample_terminal(id: &str, name: &str, ws: &str) -> CanvasNode {
        CanvasNode::Terminal(TerminalNode {
            id: id.into(),
            workspace_id: ws.into(),
            floor_id: "floor-1".into(),
            name: name.into(),
            position: CanvasPoint { x: 100.0, y: 100.0 },
            size: CanvasSize {
                width: 600.0,
                height: 400.0,
            },
            color: None,
            icon: None,
            band_id: None,
            z_index: None,
            created_at: "2026-11-30T00:00:00Z".into(),
            updated_at: "2026-11-30T00:00:00Z".into(),
            cwd: ".".into(),
            shell: None,
            command: None,
            args: None,
            agent_kind: Some("antigravity".into()),
            role: None,
            status: TerminalStatus::Idle,
            pid: Some(100),
            exit_code: None,
            cols: 120,
            rows: 32,
            pinned_name: None,
        })
    }

    #[test]
    fn resolves_cross_workspace_agents_and_chained_notes() {
        let mut reg = SpatialRegistry::default();
        reg.apply_state(
            Some("ws-a".into()),
            vec![
                Workspace {
                    id: "ws-a".into(),
                    name: "Alpha".into(),
                    root_path: "/alpha".into(),
                    space: None,
                    active_floor_id: "floor-1".into(),
                    floor_ids: vec!["floor-1".into()],
                    created_at: "now".into(),
                    updated_at: "now".into(),
                },
                Workspace {
                    id: "ws-b".into(),
                    name: "Beta".into(),
                    root_path: "/beta".into(),
                    space: None,
                    active_floor_id: "floor-1".into(),
                    floor_ids: vec!["floor-1".into()],
                    created_at: "now".into(),
                    updated_at: "now".into(),
                },
            ],
            vec![],
            vec![
                sample_terminal("t-1", "Antigravity", "ws-a"),
                sample_terminal("t-2", "Worker", "ws-b"),
            ],
            vec![],
            vec![],
        );

        reg.connect_nodes("t-1", "t-2", None, Some(true)).unwrap();
        let (n1, _, _) = reg
            .create_note(
                Some("t-1"),
                Some("ws-a"),
                Some("# Root Note\nline 2\nline 3".into()),
                Some("Root Note".into()),
                None,
                None,
            )
            .unwrap();
        let (n2, _, _) = reg
            .create_note(
                None,
                Some("ws-a"),
                Some("Chained body".into()),
                Some("Chained".into()),
                None,
                None,
            )
            .unwrap();
        reg.connect_nodes(&n1.id, &n2.id, Some(ConnectionKind::Chain), Some(true))
            .unwrap();

        let list = reg.list_for_caller(Some("t-1"), Some("ws-a"));
        assert_eq!(list.agents.len(), 1);
        assert_eq!(list.agents[0].display_name, "Worker @ Beta");
        assert!(list.agents[0].cross_workspace);
        assert_eq!(list.notes.len(), 2);
        assert_eq!(list.notes[0].depth, 0);
        assert_eq!(list.notes[1].depth, 1);

        let read = reg
            .read_note(Some("t-1"), Some("ws-a"), "Root Note", Some(2), Some(2))
            .unwrap();
        assert_eq!(read.content.as_deref(), Some("2: line 2\n3: line 3"));

        let edited = reg
            .edit_note(Some("t-1"), Some("ws-a"), "Root Note", "line 2", "LINE TWO")
            .unwrap();
        assert!(edited.content.unwrap().contains("LINE TWO"));
    }

    #[test]
    fn enforces_locked_notes_and_pty_tail() {
        let mut reg = SpatialRegistry::default();
        let (note, _, _) = reg
            .create_note(None, None, Some("hello".into()), Some("LockMe".into()), None, None)
            .unwrap();
        if let Some(CanvasNode::Note(n)) = reg.nodes.get_mut(&note.id) {
            n.locked = Some(true);
        }
        let err = reg
            .write_note(None, None, "LockMe", "overwrite".into())
            .unwrap_err();
        assert!(err.contains("locked"));

        reg.push_pty_output("t-1", "line1\r\nline2\npartial");
        reg.push_pty_output("t-1", "-done\nline4");
        assert_eq!(
            reg.read_pty_tail("t-1", 3),
            vec!["line2", "partial-done", "line4"]
        );
    }
}
