use std::collections::BTreeMap;
use std::env;
use std::io::BufReader;
use std::process::ExitCode;
use std::time::Duration;

use clap::{Args, Parser, Subcommand, ValueEnum};
use open_maestri_core::cli_proto::{
    CliAskResult, CliBatchAskItem, CliCheckResult, CliCommand, CliConnectResult, CliDebugResult,
    CliListResult, CliNoteResult, CliRequestEnvelope, CliResponseEnvelope,
};
use open_maestri_core::daemon::{run_daemon_stdio, DaemonConfig};
use open_maestri_core::domain::{
    ConnectionKind, ENV_CLI, ENV_PIPE, ENV_TERMINAL_ID, ENV_WORKSPACE_ID, PROTOCOL_VERSION,
};
use open_maestri_core::registry::next_id;
use open_maestri_core::rpc::{RpcFramer, DEFAULT_MAX_FRAME_BYTES};
use open_maestri_core::transport::{connect_endpoint, transport_kind};

#[derive(Debug, Parser)]
#[command(
    name = "open-maestri",
    version,
    about = "Open-maestri dual-mode Core Daemon (--serve) and inter-agent CLI"
)]
struct Cli {
    /// Run as the headless Core Daemon speaking NDJSON over stdio + local Named Pipe / Unix Socket.
    #[arg(long)]
    serve: bool,

    /// Override OPEN_MAESTRI_PIPE endpoint path.
    #[arg(long, global = true)]
    pipe: Option<String>,

    /// Override OPEN_MAESTRI_TERMINAL_ID caller identifier.
    #[arg(long, global = true)]
    terminal_id: Option<String>,

    /// Override OPEN_MAESTRI_WORKSPACE_ID caller workspace identifier.
    #[arg(long, global = true)]
    workspace_id: Option<String>,

    /// Output structured JSON instead of human-readable text.
    #[arg(long, global = true)]
    json: bool,

    #[command(subcommand)]
    command: Option<Commands>,
}

#[derive(Debug, Subcommand)]
enum Commands {
    /// List your identity and connected agents, notes, and portals.
    List,
    /// Send a prompt (or raw input) to a connected agent, or ask several in parallel via --batch.
    Ask(AskArgs),
    /// Read recent terminal output and status from a connected agent.
    Check(CheckArgs),
    /// Create, read, write, edit, or delete connected Markdown notes.
    Note {
        #[command(subcommand)]
        action: NoteCommands,
    },
    /// Connect two spatial canvas nodes with a rope.
    Connect(ConnectArgs),
    /// Cut an existing rope connection.
    Cut(CutArgs),
    /// Inspect OPEN_MAESTRI_* environment variables and verify daemon pipe connectivity.
    Debug,
}

#[derive(Debug, Args)]
struct AskArgs {
    /// Connected target agent name (or "Name @ Workspace").
    target: Option<String>,
    /// Prompt text or raw escape sequence.
    prompt: Option<String>,
    /// Send raw bytes/escape sequences (\n, \t, \e, \xNN) directly to the target PTY.
    #[arg(long)]
    raw: bool,
    /// Return immediately after dispatching without waiting for a reply.
    #[arg(long)]
    no_wait: bool,
    /// Timeout in milliseconds when waiting for a reply.
    #[arg(long)]
    timeout_ms: Option<u64>,
    /// JSON object mapping agent names to prompts for parallel batch execution.
    #[arg(long)]
    batch: Option<String>,
}

#[derive(Debug, Args)]
struct CheckArgs {
    /// Connected target agent name.
    target: String,
    /// Maximum number of trailing lines to fetch.
    #[arg(long, default_value_t = 80)]
    lines: usize,
}

#[derive(Debug, Subcommand)]
enum NoteCommands {
    /// Create a new Markdown note on the canvas and connect it to this terminal.
    Create {
        /// Optional initial Markdown content.
        content: Option<String>,
        /// Pin a stable note name independent of content.
        #[arg(long)]
        name: Option<String>,
        /// File the note into a named NoteStack (fichario).
        #[arg(long)]
        stack: Option<String>,
        /// Optional canvas color.
        #[arg(long)]
        color: Option<String>,
    },
    /// Read a connected note (optionally a 1-based line range).
    Read {
        name: String,
        start_line: Option<usize>,
        count: Option<usize>,
    },
    /// Replace a connected note's content entirely.
    Write { name: String, content: String },
    /// Replace the first matching substring within a connected note.
    Edit {
        name: String,
        old_text: String,
        new_text: String,
    },
    /// Delete a connected note (or an entire stack with --stack).
    Delete {
        name: String,
        #[arg(long)]
        stack: bool,
    },
}

#[derive(Debug, Clone, Copy, ValueEnum)]
enum CliConnectionKind {
    Agent,
    Note,
    Portal,
    Chain,
}

impl From<CliConnectionKind> for ConnectionKind {
    fn from(value: CliConnectionKind) -> Self {
        match value {
            CliConnectionKind::Agent => ConnectionKind::Agent,
            CliConnectionKind::Note => ConnectionKind::Note,
            CliConnectionKind::Portal => ConnectionKind::Portal,
            CliConnectionKind::Chain => ConnectionKind::Chain,
        }
    }
}

#[derive(Debug, Args)]
struct ConnectArgs {
    from: String,
    to: String,
    #[arg(long, value_enum)]
    kind: Option<CliConnectionKind>,
    #[arg(long)]
    unidirectional: bool,
}

#[derive(Debug, Args)]
struct CutArgs {
    #[arg(long)]
    id: Option<String>,
    #[arg(long)]
    from: Option<String>,
    #[arg(long)]
    to: Option<String>,
}

fn main() -> ExitCode {
    let cli = Cli::parse();

    if cli.serve {
        let mut config = DaemonConfig::default();
        config.endpoint = cli.pipe;
        if let Err(err) = run_daemon_stdio(config) {
            eprintln!("open-maestri daemon error: {err}");
            return ExitCode::FAILURE;
        }
        return ExitCode::SUCCESS;
    }

    let Some(command) = cli.command else {
        eprintln!("Usage: open-maestri [--serve | list | ask | check | note | connect | cut | debug]");
        eprintln!("Run `open-maestri --help` for full command documentation.");
        return ExitCode::from(2);
    };

    let endpoint = cli.pipe.or_else(|| env::var(ENV_PIPE).ok());
    let caller_terminal_id = cli
        .terminal_id
        .or_else(|| env::var(ENV_TERMINAL_ID).ok());
    let caller_workspace_id = cli
        .workspace_id
        .or_else(|| env::var(ENV_WORKSPACE_ID).ok());

    if matches!(command, Commands::Debug) {
        return run_debug(
            endpoint.as_deref(),
            caller_terminal_id.as_deref(),
            caller_workspace_id.as_deref(),
            cli.json,
        );
    }

    let Some(pipe_path) = endpoint else {
        eprintln!(
            "open-maestri: {ENV_PIPE} is not set. Pass --pipe <endpoint> or run inside a managed PTY. Run `open-maestri debug` for diagnostics."
        );
        return ExitCode::FAILURE;
    };

    let proto_cmd = match build_cli_command(command) {
        Ok(cmd) => cmd,
        Err(msg) => {
            eprintln!("open-maestri: {msg}");
            return ExitCode::from(2);
        }
    };

    let request = CliRequestEnvelope {
        id: next_id("req"),
        caller_terminal_id,
        caller_workspace_id,
        command: proto_cmd.clone(),
    };

    let response = match send_request(&pipe_path, &request) {
        Ok(resp) => resp,
        Err(err) => {
            eprintln!("open-maestri: connection failed on '{pipe_path}': {err}");
            eprintln!("Run `open-maestri debug` to diagnose environment and pipe connectivity.");
            return ExitCode::FAILURE;
        }
    };

    if cli.json {
        match serde_json::to_string_pretty(&response) {
            Ok(s) => println!("{s}"),
            Err(e) => {
                eprintln!("open-maestri: failed to format JSON response: {e}");
                return ExitCode::FAILURE;
            }
        }
        return if response.ok {
            ExitCode::SUCCESS
        } else {
            ExitCode::FAILURE
        };
    }

    if !response.ok {
        let msg = response
            .error
            .map(|e| format!("[{}] {}", e.code, e.message))
            .unwrap_or_else(|| "Unknown daemon error".into());
        eprintln!("open-maestri error: {msg}");
        return ExitCode::FAILURE;
    }

    print_human_output(&proto_cmd, response.data);
    ExitCode::SUCCESS
}

fn build_cli_command(command: Commands) -> Result<CliCommand, String> {
    match command {
        Commands::List => Ok(CliCommand::List),
        Commands::Ask(args) => {
            if let Some(batch_json) = args.batch {
                let targets: BTreeMap<String, String> = serde_json::from_str(&batch_json)
                    .map_err(|e| format!("Invalid --batch JSON map: {e}"))?;
                if targets.is_empty() {
                    return Err("--batch map cannot be empty".into());
                }
                Ok(CliCommand::AskBatch {
                    targets,
                    timeout_ms: args.timeout_ms,
                })
            } else {
                let target = args
                    .target
                    .ok_or_else(|| "Missing <target> argument (or pass --batch)".to_string())?;
                let prompt = args
                    .prompt
                    .ok_or_else(|| "Missing <prompt> argument".to_string())?;
                Ok(CliCommand::Ask {
                    target,
                    prompt,
                    raw: args.raw,
                    wait: !args.no_wait,
                    timeout_ms: args.timeout_ms,
                })
            }
        }
        Commands::Check(args) => Ok(CliCommand::Check {
            target: args.target,
            lines: Some(args.lines),
        }),
        Commands::Note { action } => match action {
            NoteCommands::Create {
                content,
                name,
                stack,
                color,
            } => Ok(CliCommand::NoteCreate {
                content,
                name,
                stack,
                color,
            }),
            NoteCommands::Read {
                name,
                start_line,
                count,
            } => Ok(CliCommand::NoteRead {
                name,
                start_line,
                count,
            }),
            NoteCommands::Write { name, content } => Ok(CliCommand::NoteWrite { name, content }),
            NoteCommands::Edit {
                name,
                old_text,
                new_text,
            } => Ok(CliCommand::NoteEdit {
                name,
                old_text,
                new_text,
            }),
            NoteCommands::Delete { name, stack } => Ok(CliCommand::NoteDelete { name, stack }),
        },
        Commands::Connect(args) => Ok(CliCommand::Connect {
            from: args.from,
            to: args.to,
            kind: args.kind.map(Into::into),
            bidirectional: Some(!args.unidirectional),
        }),
        Commands::Cut(args) => Ok(CliCommand::RopeCut {
            connection_id: args.id,
            from: args.from,
            to: args.to,
        }),
        Commands::Debug => Ok(CliCommand::Debug {
            env: BTreeMap::new(),
        }),
    }
}

fn send_request(
    endpoint: &str,
    request: &CliRequestEnvelope,
) -> Result<CliResponseEnvelope, String> {
    let mut stream =
        connect_endpoint(endpoint, Duration::from_secs(3)).map_err(|e| e.to_string())?;
    RpcFramer::write_frame(&mut stream, request).map_err(|e| e.to_string())?;
    let mut reader = BufReader::new(stream);
    RpcFramer::read_frame::<_, CliResponseEnvelope>(&mut reader, DEFAULT_MAX_FRAME_BYTES)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Daemon closed pipe without returning a response".to_string())
}

fn collect_env() -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for key in [ENV_PIPE, ENV_TERMINAL_ID, ENV_WORKSPACE_ID, ENV_CLI] {
        if let Ok(val) = env::var(key) {
            map.insert(key.to_string(), val);
        }
    }
    map
}

fn run_debug(
    endpoint: Option<&str>,
    caller_terminal_id: Option<&str>,
    caller_workspace_id: Option<&str>,
    as_json: bool,
) -> ExitCode {
    let observed_env = collect_env();

    let daemon_probe = endpoint.map(|ep| {
        let req = CliRequestEnvelope {
            id: next_id("dbg"),
            caller_terminal_id: caller_terminal_id.map(str::to_string),
            caller_workspace_id: caller_workspace_id.map(str::to_string),
            command: CliCommand::Debug {
                env: observed_env.clone(),
            },
        };
        send_request(ep, &req)
    });

    let healthy = matches!(&daemon_probe, Some(Ok(resp)) if resp.ok);

    if as_json {
        let daemon_value = match daemon_probe {
            Some(Ok(resp)) => serde_json::json!({
                "reachable": resp.ok,
                "response": resp.data,
                "error": resp.error,
            }),
            Some(Err(err)) => serde_json::json!({
                "reachable": false,
                "error": err,
            }),
            None => serde_json::json!({
                "reachable": false,
                "error": format!("{ENV_PIPE} is not set"),
            }),
        };
        let payload = serde_json::json!({
            "protocolVersion": PROTOCOL_VERSION,
            "transport": transport_kind(),
            "endpoint": endpoint,
            "env": observed_env,
            "daemon": daemon_value,
        });
        println!("{}", serde_json::to_string_pretty(&payload).unwrap());
        return if healthy {
            ExitCode::SUCCESS
        } else {
            ExitCode::FAILURE
        };
    }

    println!("Open-maestri Diagnostics (protocol v{PROTOCOL_VERSION})");
    println!("  Transport: {:?}", transport_kind());
    println!("  Endpoint:  {}", endpoint.unwrap_or("<unset>"));
    println!("  Env vars:");
    for key in [ENV_PIPE, ENV_TERMINAL_ID, ENV_WORKSPACE_ID, ENV_CLI] {
        let val = observed_env
            .get(key)
            .map(String::as_str)
            .unwrap_or("<unset>");
        println!("    {key} = {val}");
    }

    match daemon_probe {
        Some(Ok(resp)) if resp.ok => {
            if let Some(data) = resp.data {
                if let Ok(info) = serde_json::from_value::<CliDebugResult>(data) {
                    println!("  Daemon:    OK (pid={}, nodes={}, active_asks={}, caller_recognized={})",
                        info.daemon_pid, info.connected_nodes, info.active_asks, info.caller_recognized);
                }
            }
            ExitCode::SUCCESS
        }
        Some(Ok(resp)) => {
            let msg = resp
                .error
                .map(|e| e.message)
                .unwrap_or_else(|| "daemon returned error".into());
            eprintln!("  Daemon:    ERROR ({msg})");
            ExitCode::FAILURE
        }
        Some(Err(err)) => {
            eprintln!("  Daemon:    UNREACHABLE ({err})");
            ExitCode::FAILURE
        }
        None => {
            eprintln!("  Daemon:    NOT CONFIGURED ({ENV_PIPE} is unset)");
            ExitCode::FAILURE
        }
    }
}

fn print_human_output(cmd: &CliCommand, data: Option<serde_json::Value>) {
    let Some(val) = data else {
        return;
    };

    match cmd {
        CliCommand::List => {
            if let Ok(res) = serde_json::from_value::<CliListResult>(val) {
                if let Some(you) = res.you {
                    println!("You:");
                    if let Some(ws) = you.workspace_name {
                        println!("  - name: \"{}\" ({} @ {})", you.name, you.name, ws);
                    } else {
                        println!("  - name: \"{}\"", you.name);
                    }
                    println!();
                }
                println!("Connected agents:");
                if res.agents.is_empty() {
                    println!("  (none)");
                } else {
                    for a in res.agents {
                        println!("  - name: \"{}\" [status: {:?}]", a.display_name, a.status);
                    }
                }
                if !res.notes.is_empty() {
                    println!("\nConnected notes:");
                    for n in res.notes {
                        let indent = "  ".repeat(n.depth + 1);
                        let stack_tag = n
                            .stack_name
                            .as_deref()
                            .map(|s| format!(" [stack: {s}]"))
                            .unwrap_or_default();
                        let lock_tag = if n.locked { " [locked: true]" } else { "" };
                        println!("{indent}- name: \"{}\"{stack_tag}{lock_tag}", n.name);
                    }
                }
                if !res.portals.is_empty() {
                    println!("\nConnected portals:");
                    for p in res.portals {
                        let url_tag = p
                            .url
                            .as_deref()
                            .map(|u| format!(" ({u})"))
                            .unwrap_or_default();
                        println!("  - name: \"{}\"{url_tag}", p.name);
                    }
                }
            }
        }
        CliCommand::Ask { .. } => {
            if let Ok(res) = serde_json::from_value::<CliAskResult>(val) {
                if let Some(output) = res.output {
                    println!("{output}");
                } else {
                    println!(
                        "Delivered to \"{}\" (askId: {}, mode: {})",
                        res.target_name,
                        res.ask_id,
                        res.resolved_by.as_deref().unwrap_or("unknown")
                    );
                }
            }
        }
        CliCommand::AskBatch { .. } => {
            if let Ok(items) = serde_json::from_value::<Vec<CliBatchAskItem>>(val) {
                println!("{}", serde_json::to_string_pretty(&items).unwrap());
            }
        }
        CliCommand::Check { .. } => {
            if let Ok(res) = serde_json::from_value::<CliCheckResult>(val) {
                println!("=== {} ({:?}) ===", res.target_name, res.status);
                if !res.output.is_empty() {
                    println!("{}", res.output);
                }
            }
        }
        CliCommand::NoteCreate { .. } => {
            if let Ok(res) = serde_json::from_value::<CliNoteResult>(val) {
                println!("Created note \"{}\" (id: {})", res.name, res.id);
            }
        }
        CliCommand::NoteRead { .. } => {
            if let Ok(res) = serde_json::from_value::<CliNoteResult>(val) {
                if let Some(content) = res.content {
                    println!("{content}");
                }
            }
        }
        CliCommand::NoteWrite { .. } | CliCommand::NoteEdit { .. } => {
            if let Ok(res) = serde_json::from_value::<CliNoteResult>(val) {
                if let Some(old) = res.renamed_from {
                    println!("Updated note \"{}\" (renamed from \"{}\")", res.name, old);
                } else {
                    println!("Updated note \"{}\"", res.name);
                }
            }
        }
        CliCommand::NoteDelete { .. } => {
            println!("Deleted: {}", val);
        }
        CliCommand::Connect { .. } => {
            if let Ok(res) = serde_json::from_value::<CliConnectResult>(val) {
                println!(
                    "Connected \"{}\" <-> \"{}\" (id: {}, kind: {:?})",
                    res.source_name, res.target_name, res.connection_id, res.kind
                );
            }
        }
        CliCommand::RopeCut { .. } => {
            println!("Cut rope(s): {}", val);
        }
        CliCommand::Debug { .. } => {
            println!("{}", serde_json::to_string_pretty(&val).unwrap());
        }
    }
}
