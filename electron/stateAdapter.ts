/**
 * Maps the renderer's AppPersistedState into the Rust Core Daemon
 * `SpatialSnapshot` wire shape (camelCase, see crates/open-maestri-core/src/domain.rs).
 *
 * textBlocks and freehand drawings are purely visual and are not exposed to
 * agents; Fichário notes expose their active page as the note content.
 */
import type { AppPersistedState, CanvasNode, StickyNoteContent } from '../src/types';

export interface SpatialSnapshotWire {
  activeWorkspaceId: string | null;
  workspaces: Record<string, unknown>[];
  floors: Record<string, unknown>[];
  nodes: Record<string, unknown>[];
  bands: Record<string, unknown>[];
  connections: Record<string, unknown>[];
}

export function activeNoteMarkdown(content: StickyNoteContent): string {
  if (content.pages && content.pages.length > 0) {
    const idx = Math.min(Math.max(content.activePageIndex ?? 0, 0), content.pages.length - 1);
    return content.pages[idx]?.markdown ?? content.markdown;
  }
  return content.markdown;
}

function mapNode(node: CanvasNode, workspaceId: string, floorId: string, ts: string): Record<string, unknown> | null {
  const base = {
    id: node.id,
    workspaceId,
    floorId,
    name: node.content.name,
    position: { x: node.frame.x, y: node.frame.y },
    size: { width: node.frame.width, height: node.frame.height },
    zIndex: node.zIndex,
    createdAt: ts,
    updatedAt: ts
  };
  const c = node.content;
  switch (c.kind) {
    case 'terminal':
      return {
        kind: 'terminal',
        ...base,
        color: c.color,
        cwd: c.cwd,
        command: c.command || undefined,
        agentKind: c.preset,
        role: c.role || undefined,
        status: 'idle',
        cols: 120,
        rows: 32
      };
    case 'stickyNote':
      return {
        kind: 'note',
        ...base,
        color: c.color,
        content: activeNoteMarkdown(c),
        locked: c.locked
      };
    case 'portal':
      return {
        kind: 'portal',
        ...base,
        portalKind: 'web',
        url: c.url,
        partition: c.partition
      };
    default:
      return null;
  }
}

export function toSpatialSnapshot(state: AppPersistedState): SpatialSnapshotWire {
  const ts = new Date().toISOString();
  const snap: SpatialSnapshotWire = {
    activeWorkspaceId: state.activeWorkspaceId ?? null,
    workspaces: [],
    floors: [],
    nodes: [],
    bands: [],
    connections: []
  };

  for (const ws of state.workspaces) {
    snap.workspaces.push({
      id: ws.id,
      name: ws.name,
      rootPath: ws.rootDir,
      activeFloorId: ws.activeFloorId,
      floorIds: ws.floors.map((f) => f.id),
      createdAt: ts,
      updatedAt: ts
    });

    ws.floors.forEach((fl, order) => {
      const nodeIds: string[] = [];
      for (const node of fl.nodes) {
        const mapped = mapNode(node, ws.id, fl.id, ts);
        if (mapped) {
          snap.nodes.push(mapped);
          nodeIds.push(node.id);
        }
      }
      const known = new Set(nodeIds);
      const connectionIds: string[] = [];
      for (const conn of fl.connections) {
        if (!known.has(conn.fromNodeId) || !known.has(conn.toNodeId)) continue;
        connectionIds.push(conn.id);
        snap.connections.push({
          id: conn.id,
          workspaceId: ws.id,
          floorId: fl.id,
          sourceId: conn.fromNodeId,
          targetId: conn.toNodeId,
          kind: 'agent',
          bidirectional: true,
          createdAt: ts
        });
      }
      const bandIds: string[] = [];
      for (const band of fl.bands ?? []) {
        bandIds.push(band.id);
        snap.bands.push({
          id: band.id,
          workspaceId: ws.id,
          floorId: fl.id,
          name: band.title,
          bounds: { x: band.x, y: band.y, width: band.width, height: band.height },
          color: band.color,
          nodeIds: band.memberNodeIds.filter((id) => known.has(id)),
          collapsed: band.collapsed ?? false,
          createdAt: ts,
          updatedAt: ts
        });
      }
      snap.floors.push({
        id: fl.id,
        workspaceId: ws.id,
        name: fl.name,
        order,
        viewport: { x: fl.camera.x, y: fl.camera.y, zoom: fl.camera.zoom },
        nodeIds,
        bandIds,
        connectionIds,
        worktreePath: fl.cwd || undefined,
        branch: fl.branch || undefined,
        status: fl.statusState,
        createdAt: ts,
        updatedAt: ts
      });
    });
  }
  return snap;
}
