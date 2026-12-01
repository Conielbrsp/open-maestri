use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, Write};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::Duration;

use crate::cli_proto::{
    CliAskResult, CliBatchAskItem, CliCheckResult, CliCommand, CliDebugResult, CliRequestEnvelope,
    CliResponseEnvelope,
};
use crate::domain::{CanvasNode, ENV_PIPE, PROTOCOL_VERSION};
use crate::registry::{next_id, now_iso_utc, SpatialRegistry};
use crate::rpc::{
    decode_raw_escapes, AskInFlight, DaemonFrame, NodePlacementHint, RpcFrameError, RpcFramer,
    DEFAULT_MAX_FRAME_BYTES,
};
use crate::transport::{default_endpoint, transport_kind, IpcListener, IpcShutdownHandle, IpcStream};

#[derive(Debug, Clone)]
pub struct DaemonConfig {
    pub endpoint: Option<String>,
    pub cli_path: Option<String>,
    pub default_ask_timeout: Duration,
}

impl Default for DaemonConfig {
    fn default() -> Self {
        Self {
            endpoint: None,
            cli_path: std::env::current_exe()
                .ok()
                .map(|p| p.to_string_lossy().into_owned()),
            default_ask_timeout: Duration::from_secs(60),
        }
    }
}

struct PendingAskSlot {
    ask: AskInFlight,
    resolution: Mutex<Option<(String, String)>>, // (resolved_by, output)
    condvar: Condvar,
}

struct DaemonState {
    endpoint: String,
    registry: Mutex<SpatialRegistry>,
    pending_asks: Mutex<HashMap<String, Arc<PendingAskSlot>>>,
    stdout: Mutex<Box<dyn Write + Send>>,
    default_ask_timeout: Duration,
}

impl DaemonState {
    fn emit(&self, frame: &DaemonFrame) {
        if let Ok(mut out) = self.stdout.lock() {
            let _ = RpcFramer::write_frame(&mut *out, frame);
        }
    }

    fn emit_asks_in_flight(&self) {
        let asks = {
            let map = self.pending_asks.lock().unwrap();
            map.values().map(|slot| slot.ask.clone()).collect::<Vec<_>>()
        };
        self.emit(&DaemonFrame::AsksInFlight { asks });
    }

    fn try_resolve_ask_back(
        &self,
        from_terminal_id: &str,
        to_terminal_id: &str,
        message: &str,
    ) -> bool {
        let matched = {
            let mut map = self.pending_asks.lock().unwrap();
            let found_id = map
                .values()
                .find(|slot| {
                    slot.ask.from_terminal_id == to_terminal_id
                        && slot.ask.to_terminal_id == from_terminal_id
                })
                .map(|slot| slot.ask.ask_id.clone());
            found_id.and_then(|id| map.remove(&id))
        };

        if let Some(slot) = matched {
            let mut res = slot.resolution.lock().unwrap();
            *res = Some(("ask-back".to_string(), message.to_string()));
            slot.condvar.notify_all();
            drop(res);
            self.emit_asks_in_flight();
            true
        } else {
            false
        }
    }

    fn resolve_ask_by_query_result(&self, request_id: &str, ok: bool, output: String) -> bool {
        let matched = {
            let mut map = self.pending_asks.lock().unwrap();
            map.remove(request_id)
        };
        if let Some(slot) = matched {
            let label = if ok { "queryResult" } else { "error" };
            let mut res = slot.resolution.lock().unwrap();
            *res = Some((label.to_string(), output));
            slot.condvar.notify_all();
            drop(res);
            self.emit_asks_in_flight();
            true
        } else {
            false
        }
    }

    fn handle_main_frame(&self, frame: DaemonFrame) {
        match frame {
            DaemonFrame::State {
                active_workspace_id,
                workspaces,
                floors,
                nodes,
                bands,
                connections,
            } => {
                let mut reg = self.registry.lock().unwrap();
                reg.apply_state(
                    active_workspace_id,
                    workspaces,
                    floors,
                    nodes,
                    bands,
                    connections,
                );
            }
            DaemonFrame::RegistryUpdate {
                upsert_workspaces,
                remove_workspace_ids,
                upsert_floors,
                remove_floor_ids,
                upsert_nodes,
                remove_node_ids,
                upsert_bands,
                remove_band_ids,
                upsert_connections,
                remove_connection_ids,
            } => {
                let mut reg = self.registry.lock().unwrap();
                reg.apply_update(
                    upsert_workspaces,
                    remove_workspace_ids,
                    upsert_floors,
                    remove_floor_ids,
                    upsert_nodes,
                    remove_node_ids,
                    upsert_bands,
                    remove_band_ids,
                    upsert_connections,
                    remove_connection_ids,
                );
            }
            DaemonFrame::PtyOutput {
                terminal_id, chunk, ..
            } => {
                let mut reg = self.registry.lock().unwrap();
                reg.push_pty_output(&terminal_id, &chunk);
            }
            DaemonFrame::QueryResult {
                request_id,
                ok,
                data,
                error,
            } => {
                let text = if ok {
                    data.as_ref()
                        .and_then(|v| {
                            v.get("output")
                                .and_then(|o| o.as_str())
                                .map(str::to_string)
                                .or_else(|| Some(v.to_string()))
                        })
                        .unwrap_or_default()
                } else {
                    error
                        .map(|e| e.message)
                        .unwrap_or_else(|| "Query failed".to_string())
                };
                self.resolve_ask_by_query_result(&request_id, ok, text);
            }
            DaemonFrame::Connect {
                source_id,
                target_id,
                kind,
                bidirectional,
                ..
            } => {
                let mut reg = self.registry.lock().unwrap();
                let _ = reg.connect_nodes(&source_id, &target_id, kind, bidirectional);
            }
            DaemonFrame::RopeCut {
                connection_id,
                source_id,
                target_id,
            } => {
                let mut reg = self.registry.lock().unwrap();
                let _ = reg.cut_rope(
                    connection_id.as_deref(),
                    source_id.as_deref(),
                    target_id.as_deref(),
                );
            }
            _ => {}
        }
    }

    fn handle_cli_request(self: &Arc<Self>, req: CliRequestEnvelope) -> CliResponseEnvelope {
        let req_id = req.id.clone();
        let caller_tid = req.caller_terminal_id.as_deref();
        let caller_wid = req.caller_workspace_id.as_deref();

        match req.command {
            CliCommand::List => {
                let reg = self.registry.lock().unwrap();
                let res = reg.list_for_caller(caller_tid, caller_wid);
                CliResponseEnvelope::ok(req_id, &res)
            }
            CliCommand::Ask {
                target,
                prompt,
                raw,
                wait,
                timeout_ms,
            } => match self.execute_ask(caller_tid, caller_wid, &target, &prompt, raw, wait, timeout_ms)
            {
                Ok(res) => CliResponseEnvelope::ok(req_id, &res),
                Err(msg) => CliResponseEnvelope::err(req_id, "ASK_FAILED", msg),
            },
            CliCommand::AskBatch { targets, timeout_ms } => {
                let mut handles = Vec::new();
                for (target, prompt) in targets {
                    let state = Arc::clone(self);
                    let c_tid = req.caller_terminal_id.clone();
                    let c_wid = req.caller_workspace_id.clone();
                    handles.push(thread::spawn(move || {
                        let name = target.clone();
                        match state.execute_ask(
                            c_tid.as_deref(),
                            c_wid.as_deref(),
                            &target,
                            &prompt,
                            false,
                            true,
                            timeout_ms,
                        ) {
                            Ok(res) => CliBatchAskItem {
                                name,
                                output: res.output,
                                error: None,
                            },
                            Err(err) => CliBatchAskItem {
                                name,
                                output: None,
                                error: Some(err),
                            },
                        }
                    }));
                }
                let mut items = Vec::with_capacity(handles.len());
                for h in handles {
                    if let Ok(item) = h.join() {
                        items.push(item);
                    }
                }
                CliResponseEnvelope::ok(req_id, &items)
            }
            CliCommand::Check { target, lines } => {
                let reg = self.registry.lock().unwrap();
                match reg.resolve_connected_agent(caller_tid, caller_wid, &target) {
                    Ok(agent) => {
                        let tail = reg.read_pty_tail(&agent.id, lines.unwrap_or(80));
                        let output = tail.join("\n");
                        let res = CliCheckResult {
                            target_id: agent.id.clone(),
                            target_name: agent.name.clone(),
                            status: agent.status,
                            lines: tail,
                            output,
                        };
                        CliResponseEnvelope::ok(req_id, &res)
                    }
                    Err(msg) => CliResponseEnvelope::err(req_id, "NOT_FOUND", msg),
                }
            }
            CliCommand::NoteCreate {
                content,
                name,
                stack,
                color,
            } => {
                let outcome = {
                    let mut reg = self.registry.lock().unwrap();
                    reg.create_note(caller_tid, caller_wid, content, name, stack, color)
                };
                match outcome {
                    Ok((note, created_stack, connection)) => {
                        if let Some(st) = created_stack {
                            self.emit(&DaemonFrame::PlaceNode {
                                node: CanvasNode::NoteStack(st),
                                anchor_node_id: req.caller_terminal_id.clone(),
                                placement: Some(NodePlacementHint::Left),
                                connect_to_anchor: Some(true),
                            });
                        }
                        self.emit(&DaemonFrame::PlaceNode {
                            node: CanvasNode::Note(note.clone()),
                            anchor_node_id: req.caller_terminal_id.clone(),
                            placement: Some(NodePlacementHint::Left),
                            connect_to_anchor: Some(note.stack_id.is_none()),
                        });
                        if let Some(conn) = connection {
                            self.emit(&DaemonFrame::Connect {
                                connection_id: Some(conn.id),
                                source_id: conn.source_id,
                                target_id: conn.target_id,
                                workspace_id: Some(conn.workspace_id),
                                floor_id: Some(conn.floor_id),
                                kind: Some(conn.kind),
                                bidirectional: Some(conn.bidirectional),
                            });
                        }
                        let res = crate::cli_proto::CliNoteResult {
                            id: note.id,
                            name: note.name,
                            renamed_from: None,
                            locked: note.locked.unwrap_or(false),
                            stack_id: note.stack_id,
                            content: Some(note.content),
                            total_lines: None,
                            start_line: None,
                        };
                        CliResponseEnvelope::ok(req_id, &res)
                    }
                    Err(msg) => CliResponseEnvelope::err(req_id, "NOTE_CREATE_FAILED", msg),
                }
            }
            CliCommand::NoteRead {
                name,
                start_line,
                count,
            } => {
                let reg = self.registry.lock().unwrap();
                match reg.read_note(caller_tid, caller_wid, &name, start_line, count) {
                    Ok(res) => CliResponseEnvelope::ok(req_id, &res),
                    Err(msg) => CliResponseEnvelope::err(req_id, "NOTE_READ_FAILED", msg),
                }
            }
            CliCommand::NoteWrite { name, content } => {
                let res = {
                    let mut reg = self.registry.lock().unwrap();
                    reg.write_note(caller_tid, caller_wid, &name, content)
                };
                match res {
                    Ok(note_res) => {
                        self.emit(&DaemonFrame::Query {
                            request_id: next_id("q"),
                            method: "note.write".into(),
                            params: serde_json::json!({
                                "noteId": note_res.id,
                                "name": note_res.name,
                                "content": note_res.content,
                            }),
                        });
                        CliResponseEnvelope::ok(req_id, &note_res)
                    }
                    Err(msg) => CliResponseEnvelope::err(req_id, "NOTE_WRITE_FAILED", msg),
                }
            }
            CliCommand::NoteEdit {
                name,
                old_text,
                new_text,
            } => {
                let res = {
                    let mut reg = self.registry.lock().unwrap();
                    reg.edit_note(caller_tid, caller_wid, &name, &old_text, &new_text)
                };
                match res {
                    Ok(note_res) => {
                        self.emit(&DaemonFrame::Query {
                            request_id: next_id("q"),
                            method: "note.write".into(),
                            params: serde_json::json!({
                                "noteId": note_res.id,
                                "name": note_res.name,
                                "content": note_res.content,
                            }),
                        });
                        CliResponseEnvelope::ok(req_id, &note_res)
                    }
                    Err(msg) => CliResponseEnvelope::err(req_id, "NOTE_EDIT_FAILED", msg),
                }
            }
            CliCommand::NoteDelete { name, stack } => {
                let res = {
                    let mut reg = self.registry.lock().unwrap();
                    reg.delete_note(caller_tid, caller_wid, &name, stack)
                };
                match res {
                    Ok(removed_ids) => {
                        self.emit(&DaemonFrame::Query {
                            request_id: next_id("q"),
                            method: "note.delete".into(),
                            params: serde_json::json!({
                                "removedIds": removed_ids,
                                "stack": stack,
                            }),
                        });
                        CliResponseEnvelope::ok(
                            req_id,
                            &serde_json::json!({ "removedIds": removed_ids }),
                        )
                    }
                    Err(msg) => CliResponseEnvelope::err(req_id, "NOTE_DELETE_FAILED", msg),
                }
            }
            CliCommand::Connect {
                from,
                to,
                kind,
                bidirectional,
            } => {
                let res = {
                    let mut reg = self.registry.lock().unwrap();
                    reg.connect_nodes(&from, &to, kind, bidirectional)
                };
                match res {
                    Ok((conn, summary)) => {
                        self.emit(&DaemonFrame::Connect {
                            connection_id: Some(conn.id),
                            source_id: conn.source_id,
                            target_id: conn.target_id,
                            workspace_id: Some(conn.workspace_id),
                            floor_id: Some(conn.floor_id),
                            kind: Some(conn.kind),
                            bidirectional: Some(conn.bidirectional),
                        });
                        CliResponseEnvelope::ok(req_id, &summary)
                    }
                    Err(msg) => CliResponseEnvelope::err(req_id, "CONNECT_FAILED", msg),
                }
            }
            CliCommand::RopeCut {
                connection_id,
                from,
                to,
            } => {
                let removed = {
                    let mut reg = self.registry.lock().unwrap();
                    reg.cut_rope(connection_id.as_deref(), from.as_deref(), to.as_deref())
                };
                for cid in &removed {
                    self.emit(&DaemonFrame::RopeCut {
                        connection_id: Some(cid.clone()),
                        source_id: from.clone(),
                        target_id: to.clone(),
                    });
                }
                CliResponseEnvelope::ok(req_id, &serde_json::json!({ "removedIds": removed }))
            }
            CliCommand::Debug { .. } => {
                let (connected_nodes, caller_recognized) = {
                    let reg = self.registry.lock().unwrap();
                    (
                        reg.nodes.len(),
                        caller_tid
                            .map(|id| reg.nodes.contains_key(id))
                            .unwrap_or(false),
                    )
                };
                let active_asks = self.pending_asks.lock().unwrap().len();
                let res = CliDebugResult {
                    daemon_pid: std::process::id(),
                    protocol_version: PROTOCOL_VERSION,
                    endpoint: self.endpoint.clone(),
                    transport: transport_kind(),
                    connected_nodes,
                    active_asks,
                    caller_recognized,
                };
                CliResponseEnvelope::ok(req_id, &res)
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn execute_ask(
        &self,
        caller_tid: Option<&str>,
        caller_wid: Option<&str>,
        target: &str,
        prompt: &str,
        raw: bool,
        wait: bool,
        timeout_ms: Option<u64>,
    ) -> Result<CliAskResult, String> {
        let (target_id, target_name, from_id, from_name) = {
            let reg = self.registry.lock().unwrap();
            let agent = reg.resolve_connected_agent(caller_tid, caller_wid, target)?;
            let fid = caller_tid.unwrap_or("anonymous").to_string();
            let fname = caller_tid
                .and_then(|id| reg.nodes.get(id))
                .map(|n| n.name().to_string())
                .unwrap_or_else(|| "CLI".to_string());
            (agent.id.clone(), agent.name.clone(), fid, fname)
        };

        let ask_id = next_id("ask");

        if raw {
            let decoded = decode_raw_escapes(prompt)?;
            self.emit(&DaemonFrame::PtyWrite {
                terminal_id: target_id.clone(),
                data: decoded,
                raw: true,
                source_terminal_id: caller_tid.map(str::to_string),
            });
            return Ok(CliAskResult {
                ask_id,
                target_id,
                target_name,
                delivered: true,
                resolved_by: Some("raw".into()),
                output: None,
            });
        }

        // Check if this ask resolves an existing ask-back waiting in the opposite direction.
        let resolved_opposite = self.try_resolve_ask_back(&from_id, &target_id, prompt);

        self.emit(&DaemonFrame::DeliverPrompt {
            ask_id: ask_id.clone(),
            from_terminal_id: from_id.clone(),
            from_name,
            to_terminal_id: target_id.clone(),
            to_name: target_name.clone(),
            prompt: prompt.to_string(),
            reply_expected: wait && !resolved_opposite,
            raw: Some(false),
        });

        if resolved_opposite {
            return Ok(CliAskResult {
                ask_id,
                target_id,
                target_name,
                delivered: true,
                resolved_by: Some("ask-back".into()),
                output: Some("Resolved pending ask-back".into()),
            });
        }

        if !wait {
            return Ok(CliAskResult {
                ask_id,
                target_id,
                target_name,
                delivered: true,
                resolved_by: Some("fire-and-forget".into()),
                output: None,
            });
        }

        let preview: String = prompt.chars().take(120).collect();
        let slot = Arc::new(PendingAskSlot {
            ask: AskInFlight {
                ask_id: ask_id.clone(),
                from_terminal_id: from_id,
                to_terminal_id: target_id.clone(),
                started_at: now_iso_utc(),
                prompt_preview: Some(preview),
            },
            resolution: Mutex::new(None),
            condvar: Condvar::new(),
        });

        {
            let mut map = self.pending_asks.lock().unwrap();
            map.insert(ask_id.clone(), Arc::clone(&slot));
        }
        self.emit_asks_in_flight();

        let timeout = timeout_ms
            .map(Duration::from_millis)
            .unwrap_or(self.default_ask_timeout);

        let guard = slot.resolution.lock().unwrap();
        let (guard, wait_res) = slot
            .condvar
            .wait_timeout_while(guard, timeout, |val| val.is_none())
            .unwrap();

        if let Some((resolved_by, output)) = guard.clone() {
            Ok(CliAskResult {
                ask_id,
                target_id,
                target_name,
                delivered: true,
                resolved_by: Some(resolved_by),
                output: Some(output),
            })
        } else {
            drop(guard);
            let _ = wait_res;
            {
                let mut map = self.pending_asks.lock().unwrap();
                map.remove(&ask_id);
            }
            self.emit_asks_in_flight();
            Ok(CliAskResult {
                ask_id,
                target_id,
                target_name,
                delivered: true,
                resolved_by: Some("timeout".into()),
                output: None,
            })
        }
    }
}

fn serve_client_connection(state: Arc<DaemonState>, mut stream: IpcStream) {
    let mut reader = BufReader::new(&mut stream);
    match RpcFramer::read_frame::<_, CliRequestEnvelope>(&mut reader, DEFAULT_MAX_FRAME_BYTES) {
        Ok(Some(req)) => {
            let response = state.handle_cli_request(req);
            let stream = reader.into_inner();
            let _ = RpcFramer::write_frame(stream, &response);
        }
        Ok(None) => {}
        Err(err) => {
            let stream = reader.into_inner();
            let resp = CliResponseEnvelope::err("unknown", "BAD_REQUEST", err.to_string());
            let _ = RpcFramer::write_frame(stream, &resp);
        }
    }
}

pub struct RunningDaemon {
    pub endpoint: String,
    shutdown: IpcShutdownHandle,
    accept_thread: Option<thread::JoinHandle<()>>,
    stdin_thread: Option<thread::JoinHandle<()>>,
}

impl RunningDaemon {
    pub fn shutdown(mut self) {
        self.shutdown.shutdown();
        if let Some(t) = self.accept_thread.take() {
            let _ = t.join();
        }
        if let Some(t) = self.stdin_thread.take() {
            let _ = t.join();
        }
    }
}

/// Starts the daemon on background threads (useful for embedding and integration tests).
pub fn spawn_daemon<R, W>(
    config: DaemonConfig,
    stdin_reader: R,
    stdout_writer: W,
) -> io::Result<RunningDaemon>
where
    R: BufRead + Send + 'static,
    W: Write + Send + 'static,
{
    let endpoint = config.endpoint.unwrap_or_else(default_endpoint);
    let mut listener = IpcListener::bind(&endpoint)?;
    let shutdown = listener.shutdown_handle();

    let state = Arc::new(DaemonState {
        endpoint: endpoint.clone(),
        registry: Mutex::new(SpatialRegistry::default()),
        pending_asks: Mutex::new(HashMap::new()),
        stdout: Mutex::new(Box::new(stdout_writer)),
        default_ask_timeout: config.default_ask_timeout,
    });

    // Emit initial ready frame as soon as the pipe/socket is bound.
    state.emit(&DaemonFrame::Ready {
        protocol_version: PROTOCOL_VERSION,
        pid: std::process::id(),
        env_var_name: ENV_PIPE.to_string(),
        env_var_value: endpoint.clone(),
        transport: transport_kind(),
        cli_path: config.cli_path,
    });

    let accept_state = Arc::clone(&state);
    let accept_thread = thread::spawn(move || {
        while let Ok(Some(stream)) = listener.accept() {
            let client_state = Arc::clone(&accept_state);
            thread::spawn(move || serve_client_connection(client_state, stream));
        }
    });

    let stdin_state = Arc::clone(&state);
    let stdin_shutdown = shutdown.clone();
    let stdin_thread = thread::spawn(move || {
        let mut reader = stdin_reader;
        loop {
            match RpcFramer::read_frame::<_, DaemonFrame>(&mut reader, DEFAULT_MAX_FRAME_BYTES) {
                Ok(Some(frame)) => stdin_state.handle_main_frame(frame),
                Ok(None) => break,
                Err(RpcFrameError::Io(_)) => break,
                Err(err) => {
                    eprintln!("[open-maestri-daemon] malformed stdin frame: {err}");
                }
            }
        }
        stdin_shutdown.shutdown();
    });

    Ok(RunningDaemon {
        endpoint,
        shutdown,
        accept_thread: Some(accept_thread),
        stdin_thread: Some(stdin_thread),
    })
}

/// Runs the daemon synchronously until `stdin` closes (standard `--serve` entrypoint).
pub fn run_daemon_stdio(config: DaemonConfig) -> io::Result<()> {
    let stdin = BufReader::new(io::stdin());
    let stdout = io::stdout();
    let mut running = spawn_daemon(config, stdin, stdout)?;
    if let Some(t) = running.stdin_thread.take() {
        let _ = t.join();
    }
    running.shutdown();
    Ok(())
}
