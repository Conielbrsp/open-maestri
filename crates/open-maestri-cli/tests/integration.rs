use std::io::BufReader;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use open_maestri_core::cli_proto::{
    CliAskResult, CliBatchAskItem, CliCheckResult, CliListResult, CliNoteResult,
    CliResponseEnvelope,
};
use open_maestri_core::domain::{
    CanvasNode, CanvasPoint, CanvasSize, Connection, ConnectionKind, ENV_PIPE, ENV_TERMINAL_ID,
    ENV_WORKSPACE_ID, PROTOCOL_VERSION, PortalKind, PortalNode, TerminalNode, TerminalStatus,
    Workspace,
};
use open_maestri_core::rpc::{DaemonFrame, RpcFramer, DEFAULT_MAX_FRAME_BYTES};

fn bin_path() -> &'static str {
    env!("CARGO_BIN_EXE_open-maestri")
}

fn make_terminal(id: &str, name: &str, ws: &str) -> CanvasNode {
    CanvasNode::Terminal(TerminalNode {
        id: id.into(),
        workspace_id: ws.into(),
        floor_id: "floor-1".into(),
        name: name.into(),
        position: CanvasPoint { x: 400.0, y: 200.0 },
        size: CanvasSize {
            width: 640.0,
            height: 400.0,
        },
        color: Some("blue".into()),
        icon: None,
        band_id: None,
        z_index: Some(1),
        created_at: "2026-11-30T00:00:00Z".into(),
        updated_at: "2026-11-30T00:00:00Z".into(),
        cwd: ".".into(),
        shell: None,
        command: None,
        args: None,
        agent_kind: Some("antigravity".into()),
        role: None,
        status: TerminalStatus::Idle,
        pid: Some(1000),
        exit_code: None,
        cols: 120,
        rows: 32,
        pinned_name: Some(true),
    })
}

fn run_cli(
    pipe: &str,
    terminal_id: &str,
    workspace_id: &str,
    args: &[&str],
) -> (bool, String, String) {
    let out = Command::new(bin_path())
        .env(ENV_PIPE, pipe)
        .env(ENV_TERMINAL_ID, terminal_id)
        .env(ENV_WORKSPACE_ID, workspace_id)
        .args(args)
        .output()
        .expect("failed to execute open-maestri CLI");
    (
        out.status.success(),
        String::from_utf8_lossy(&out.stdout).into_owned(),
        String::from_utf8_lossy(&out.stderr).into_owned(),
    )
}

#[test]
fn dual_mode_daemon_and_cli_end_to_end_over_real_pipe() {
    let mut daemon = Command::new(bin_path())
        .arg("--serve")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("failed to spawn open-maestri --serve");

    let mut daemon_stdin = daemon.stdin.take().unwrap();
    let daemon_stdout = daemon.stdout.take().unwrap();

    // Stream daemon stdout frames into a channel so tests can assert frames without deadlocking.
    let (tx, rx) = mpsc::channel::<DaemonFrame>();
    let reader_thread = thread::spawn(move || {
        let mut reader = BufReader::new(daemon_stdout);
        while let Ok(Some(frame)) =
            RpcFramer::read_frame::<_, DaemonFrame>(&mut reader, DEFAULT_MAX_FRAME_BYTES)
        {
            if tx.send(frame).is_err() {
                break;
            }
        }
    });

    // 1. Expect initial `ready` frame advertising OPEN_MAESTRI_PIPE.
    let ready = rx
        .recv_timeout(Duration::from_secs(5))
        .expect("daemon did not emit ready frame");
    let pipe_endpoint = match ready {
        DaemonFrame::Ready {
            protocol_version,
            env_var_name,
            env_var_value,
            ..
        } => {
            assert_eq!(protocol_version, PROTOCOL_VERSION);
            assert_eq!(env_var_name, ENV_PIPE);
            assert!(!env_var_value.is_empty());
            env_var_value
        }
        other => panic!("expected Ready frame, got {other:?}"),
    };

    // 2. Push authoritative spatial state & PTY output to daemon stdin.
    let state_frame = DaemonFrame::State {
        active_workspace_id: Some("ws-1".into()),
        workspaces: vec![
            Workspace {
                id: "ws-1".into(),
                name: "Core".into(),
                root_path: ".".into(),
                space: None,
                active_floor_id: "floor-1".into(),
                floor_ids: vec!["floor-1".into()],
                created_at: "now".into(),
                updated_at: "now".into(),
            },
            Workspace {
                id: "ws-2".into(),
                name: "Frontend".into(),
                root_path: "./apps/canvas".into(),
                space: None,
                active_floor_id: "floor-2".into(),
                floor_ids: vec!["floor-2".into()],
                created_at: "now".into(),
                updated_at: "now".into(),
            },
        ],
        floors: vec![],
        nodes: vec![
            make_terminal("term-1", "Antigravity", "ws-1"),
            make_terminal("term-2", "Antigravity #2", "ws-1"),
            make_terminal("term-3", "Canvas Dev", "ws-2"),
            CanvasNode::Portal(PortalNode {
                id: "portal-1".into(),
                workspace_id: "ws-1".into(),
                floor_id: "floor-1".into(),
                name: "Preview".into(),
                position: CanvasPoint { x: 900.0, y: 200.0 },
                size: CanvasSize {
                    width: 800.0,
                    height: 600.0,
                },
                color: None,
                icon: None,
                band_id: None,
                z_index: None,
                created_at: "now".into(),
                updated_at: "now".into(),
                portal_kind: PortalKind::Web,
                url: Some("http://localhost:5173".into()),
                device_id: None,
                title: Some("Open-maestri Canvas".into()),
                partition: None,
            }),
        ],
        bands: vec![],
        connections: vec![
            Connection {
                id: "conn-1".into(),
                workspace_id: "ws-1".into(),
                floor_id: "floor-1".into(),
                source_id: "term-1".into(),
                target_id: "term-2".into(),
                source_workspace_id: Some("ws-1".into()),
                target_workspace_id: Some("ws-1".into()),
                kind: ConnectionKind::Agent,
                label: None,
                bidirectional: true,
                created_at: "now".into(),
            },
            Connection {
                id: "conn-2".into(),
                workspace_id: "ws-1".into(),
                floor_id: "floor-1".into(),
                source_id: "term-1".into(),
                target_id: "portal-1".into(),
                source_workspace_id: Some("ws-1".into()),
                target_workspace_id: Some("ws-1".into()),
                kind: ConnectionKind::Portal,
                label: None,
                bidirectional: true,
                created_at: "now".into(),
            },
        ],
    };
    RpcFramer::write_frame(&mut daemon_stdin, &state_frame).unwrap();
    RpcFramer::write_frame(
        &mut daemon_stdin,
        &DaemonFrame::PtyOutput {
            terminal_id: "term-2".into(),
            chunk: "Analyzing app.asar...\r\nFound RpcFramer\r\n".into(),
            timestamp: Some("now".into()),
            sequence: Some(1),
        },
    )
    .unwrap();

    // Brief sync via debug command (waits until daemon processed stdin state).
    let mut ready_state = false;
    for _ in 0..30 {
        let (ok, stdout, _) = run_cli(&pipe_endpoint, "term-1", "ws-1", &["debug", "--json"]);
        if ok && stdout.contains("\"callerRecognized\": true") {
            ready_state = true;
            break;
        }
        thread::sleep(Duration::from_millis(25));
    }
    assert!(ready_state, "daemon did not apply initial state in time");

    // 3. Test `list`.
    let (ok, stdout, stderr) = run_cli(&pipe_endpoint, "term-1", "ws-1", &["list", "--json"]);
    assert!(ok, "list failed: {stderr}");
    let env_list: CliResponseEnvelope = serde_json::from_str(&stdout).unwrap();
    assert!(env_list.ok);
    let list_res: CliListResult = serde_json::from_value(env_list.data.unwrap()).unwrap();
    assert_eq!(list_res.you.unwrap().name, "Antigravity");
    assert_eq!(list_res.agents.len(), 1);
    assert_eq!(list_res.agents[0].name, "Antigravity #2");
    assert_eq!(list_res.portals.len(), 1);

    // 4. Test `check`.
    let (ok, stdout, stderr) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &["check", "Antigravity #2", "--json"],
    );
    assert!(ok, "check failed: {stderr}");
    let env_check: CliResponseEnvelope = serde_json::from_str(&stdout).unwrap();
    let check_res: CliCheckResult = serde_json::from_value(env_check.data.unwrap()).unwrap();
    assert!(check_res.output.contains("Found RpcFramer"));

    // 5. Test `connect` (wire term-1 <-> term-3 across workspaces).
    let (ok, _, stderr) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &["connect", "Antigravity", "Canvas Dev", "--json"],
    );
    assert!(ok, "connect failed: {stderr}");
    let conn_frame = rx.recv_timeout(Duration::from_secs(3)).unwrap();
    assert!(matches!(conn_frame, DaemonFrame::Connect { .. }));

    // Confirm cross-workspace display name in `list`.
    let (ok, stdout, _) = run_cli(&pipe_endpoint, "term-1", "ws-1", &["list", "--json"]);
    assert!(ok);
    let env_list2: CliResponseEnvelope = serde_json::from_str(&stdout).unwrap();
    let list_res2: CliListResult = serde_json::from_value(env_list2.data.unwrap()).unwrap();
    assert!(list_res2
        .agents
        .iter()
        .any(|a| a.display_name == "Canvas Dev @ Frontend" && a.cross_workspace));

    // 6. Test note CRUD: create -> read -> write -> edit -> delete.
    let (ok, stdout, stderr) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &[
            "note",
            "create",
            "# Squad Board\nPhase 1 WIP",
            "--name",
            "Squad Board",
            "--color",
            "amber",
            "--json",
        ],
    );
    assert!(ok, "note create failed: {stderr}");
    let create_env: CliResponseEnvelope = serde_json::from_str(&stdout).unwrap();
    let created: CliNoteResult = serde_json::from_value(create_env.data.unwrap()).unwrap();
    assert_eq!(created.name, "Squad Board");

    // Expect PlaceNode and Connect emitted on daemon stdout.
    let f1 = rx.recv_timeout(Duration::from_secs(3)).unwrap();
    let f2 = rx.recv_timeout(Duration::from_secs(3)).unwrap();
    assert!(matches!(f1, DaemonFrame::PlaceNode { .. }));
    assert!(matches!(f2, DaemonFrame::Connect { .. }));

    let (ok, stdout, _) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &["note", "read", "Squad Board", "--json"],
    );
    assert!(ok);
    let read_env: CliResponseEnvelope = serde_json::from_str(&stdout).unwrap();
    let read_note: CliNoteResult = serde_json::from_value(read_env.data.unwrap()).unwrap();
    assert!(read_note.content.unwrap().contains("2: Phase 1 WIP"));

    let (ok, _, _) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &["note", "edit", "Squad Board", "WIP", "DONE", "--json"],
    );
    assert!(ok);
    let _ = rx.recv_timeout(Duration::from_secs(3)).unwrap(); // note.write query

    let (ok, stdout, _) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &["note", "read", "Squad Board", "--json"],
    );
    assert!(ok);
    assert!(stdout.contains("Phase 1 DONE"));

    let (ok, _, _) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &["note", "write", "Squad Board", "# Replaced\nLine B", "--json"],
    );
    assert!(ok);
    let _ = rx.recv_timeout(Duration::from_secs(3)).unwrap(); // note.write query

    let (ok, _, _) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &["note", "delete", "Squad Board", "--json"],
    );
    assert!(ok);
    let _ = rx.recv_timeout(Duration::from_secs(3)).unwrap(); // note.delete query

    // 7. Test `ask --raw` -> emits PtyWrite with decoded escape sequence.
    let (ok, stdout, stderr) = run_cli(
        &pipe_endpoint,
        "term-1",
        "ws-1",
        &["ask", "Antigravity #2", "--raw", r"2\n", "--json"],
    );
    assert!(ok, "ask --raw failed: stdout={stdout} stderr={stderr}");
    match rx.recv_timeout(Duration::from_secs(3)).unwrap() {
        DaemonFrame::PtyWrite {
            terminal_id,
            data,
            raw,
            ..
        } => {
            assert_eq!(terminal_id, "term-2");
            assert_eq!(data, "2\n");
            assert!(raw);
        }
        other => panic!("expected PtyWrite frame, got {other:?}"),
    }

    // 8. Test real concurrent ask + ask-back resolution over Named Pipe / Unix Socket!
    let pipe_for_asker = pipe_endpoint.clone();
    let asker_handle = thread::spawn(move || {
        run_cli(
            &pipe_for_asker,
            "term-1",
            "ws-1",
            &[
                "ask",
                "Antigravity #2",
                "Report protocol status",
                "--timeout-ms",
                "5000",
                "--json",
            ],
        )
    });

    // Wait until daemon emits DeliverPrompt + AsksInFlight for term-1 -> term-2.
    let mut saw_deliver = false;
    let mut saw_in_flight = false;
    for _ in 0..4 {
        let frame = rx.recv_timeout(Duration::from_secs(3)).unwrap();
        match frame {
            DaemonFrame::DeliverPrompt {
                to_terminal_id,
                reply_expected,
                ..
            } => {
                assert_eq!(to_terminal_id, "term-2");
                assert!(reply_expected);
                saw_deliver = true;
            }
            DaemonFrame::AsksInFlight { asks } if !asks.is_empty() => {
                saw_in_flight = true;
            }
            _ => {}
        }
        if saw_deliver && saw_in_flight {
            break;
        }
    }
    assert!(saw_deliver && saw_in_flight);

    // Target (term-2) responds via ask-back to Antigravity (term-1)!
    let (ok_reply, _, stderr_reply) = run_cli(
        &pipe_endpoint,
        "term-2",
        "ws-1",
        &["ask", "Antigravity", "All protocols verified", "--json"],
    );
    assert!(ok_reply, "ask-back reply failed: {stderr_reply}");

    let (ok_ask, ask_stdout, ask_stderr) = asker_handle.join().unwrap();
    assert!(ok_ask, "waiting ask failed: {ask_stderr}");
    let ask_env: CliResponseEnvelope = serde_json::from_str(&ask_stdout).unwrap();
    let ask_res: CliAskResult = serde_json::from_value(ask_env.data.unwrap()).unwrap();
    assert_eq!(ask_res.resolved_by.as_deref(), Some("ask-back"));
    assert_eq!(ask_res.output.as_deref(), Some("All protocols verified"));

    // Drain frames from ask-back resolution.
    while rx.try_recv().is_ok() {}

    // 9. Test `ask --batch` resolved via host QueryResult on daemon stdin.
    let pipe_for_batch = pipe_endpoint.clone();
    let batch_handle = thread::spawn(move || {
        run_cli(
            &pipe_for_batch,
            "term-1",
            "ws-1",
            &[
                "ask",
                "--batch",
                r#"{"Antigravity #2": "batch ping"}"#,
                "--timeout-ms",
                "5000",
                "--json",
            ],
        )
    });

    // Wait for DeliverPrompt, capture askId, send QueryResult back to daemon stdin.
    let batch_ask_id = loop {
        match rx.recv_timeout(Duration::from_secs(3)).unwrap() {
            DaemonFrame::DeliverPrompt { ask_id, prompt, .. } if prompt == "batch ping" => {
                break ask_id;
            }
            _ => {}
        }
    };
    RpcFramer::write_frame(
        &mut daemon_stdin,
        &DaemonFrame::QueryResult {
            request_id: batch_ask_id,
            ok: true,
            data: Some(serde_json::json!({ "output": "batch pong" })),
            error: None,
        },
    )
    .unwrap();

    let (ok_batch, batch_stdout, batch_stderr) = batch_handle.join().unwrap();
    assert!(ok_batch, "batch ask failed: {batch_stderr}");
    let batch_env: CliResponseEnvelope = serde_json::from_str(&batch_stdout).unwrap();
    let items: Vec<CliBatchAskItem> = serde_json::from_value(batch_env.data.unwrap()).unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].name, "Antigravity #2");
    assert_eq!(items[0].output.as_deref(), Some("batch pong"));

    // 10. Close daemon stdin and verify clean exit.
    drop(daemon_stdin);
    let status = daemon.wait().expect("failed waiting on daemon exit");
    assert!(status.success(), "daemon exited with {status}");
    let _ = reader_thread.join();
}
