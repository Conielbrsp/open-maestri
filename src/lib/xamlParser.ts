export type XamlCategory =
  | 'control'
  | 'flowchart'
  | 'statemachine'
  | 'error'
  | 'ui'
  | 'data'
  | 'invoke'
  | 'log'
  | 'comment'
  | 'other';

export interface XamlArgument {
  name: string;
  direction: 'In' | 'Out' | 'InOut' | 'Property';
  type: string;
  annotation?: string;
}

export interface XamlVariable {
  name: string;
  type: string;
  defaultValue?: string;
  scope?: string;
}

export interface XamlProperty {
  name: string;
  value: string;
}

export interface XamlSlot {
  label: string;
  kind: 'body' | 'then' | 'else' | 'elseif' | 'try' | 'catch' | 'finally' | 'case' | 'default' | 'branch' | 'entry' | 'exit';
  nodes: XamlActivityNode[];
}

export interface FlowchartLink {
  fromId: string;
  toId: string;
  kind: 'Next' | 'True' | 'False' | 'Case' | 'Default' | 'To';
  label?: string;
}

export interface FlowchartGraphNode {
  id: string;
  refName?: string;
  kind: 'step' | 'decision' | 'switch' | 'state' | 'finalState';
  displayName: string;
  annotation?: string;
  condition?: string;
  expression?: string;
  hasEntry?: boolean;
  hasExit?: boolean;
  x: number;
  y: number;
  activity?: XamlActivityNode;
}

export interface FlowchartGraph {
  kind: 'Flowchart' | 'StateMachine';
  startNodeId?: string;
  nodes: FlowchartGraphNode[];
  links: FlowchartLink[];
}

export interface XamlActivityNode {
  id: string;
  idRef?: string;
  tag: string;
  displayName: string;
  category: XamlCategory;
  annotation?: string;
  properties: XamlProperty[];
  variables: XamlVariable[];
  slots: XamlSlot[];
  flowchart?: FlowchartGraph;
}

export interface ParsedXamlWorkflow {
  ok: boolean;
  error?: string;
  workflowName: string;
  rootKind: 'Sequence' | 'Flowchart' | 'StateMachine' | 'Activity';
  arguments: XamlArgument[];
  allVariables: XamlVariable[];
  rootActivity: XamlActivityNode | null;
  totalActivities: number;
}

const SKIP_TAGS = new Set([
  'TextExpression.NamespacesForImplementation',
  'TextExpression.ReferencesForImplementation',
  'VisualBasic.Settings',
  'WorkflowViewStateService.ViewState',
  'ViewStateData',
  'Members',
  'Property',
  'NamespacesForImplementation',
  'ReferencesForImplementation',
  'Settings',
  'ViewState',
  'Variables',
  'Arguments',
  'Dictionary',
  'AssemblyReference',
  'String',
  'Boolean',
  'Int32',
  'Double',
  'Point',
  'PointCollection',
  'Size',
  'TargetAnchorable',
  'TargetApp',
  'ImageTarget',
  'FuzzySelectorArgument',
  'InArgument',
  'OutArgument',
  'InOutArgument',
  'DelegateInArgument',
  'DelegateOutArgument',
  'ActivityAction',
  'ActivityFunc',
  'CSharpValue',
  'CSharpReference',
  'VisualBasicValue',
  'VisualBasicReference',
  'Reference'
]);

const SKIP_ATTRS = new Set([
  'DisplayName',
  'IdRef',
  'AnnotationText',
  'VirtualizedContainerService.HintSize',
  'HintSize',
  'IsExpanded',
  'IsPinned',
  'IsAnnotationDocked',
  'Name',
  'TypeArguments',
  'Class'
]);

function localName(el: Element): string {
  return el.localName || el.tagName.split(':').pop() || el.tagName;
}

function getAttrByLocalName(el: Element, name: string): string | undefined {
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    const ln = attr.localName || attr.name.split(':').pop() || attr.name;
    if (ln === name || attr.name.endsWith(`.${name}`)) {
      return attr.value;
    }
  }
  return undefined;
}

export function formatClrType(raw: string): string {
  if (!raw) return 'Object';
  return raw
    .replace(/\b[a-z0-9_]+:/gi, '')
    .replace(/InArgument\((.+)\)/, '$1')
    .replace(/OutArgument\((.+)\)/, '$1')
    .replace(/InOutArgument\((.+)\)/, '$1')
    .replace(/Int32/g, 'Int32')
    .replace(/Boolean/g, 'Bool')
    .trim();
}

function classifyActivity(tag: string): XamlCategory {
  const t = tag.toLowerCase();
  if (
    t === 'sequence' ||
    t === 'if' ||
    t === 'elseif' ||
    t === 'else' ||
    t === 'while' ||
    t === 'dowhile' ||
    t === 'foreach' ||
    t === 'foreachrow' ||
    t === 'foreachrowindatatable' ||
    t === 'parallel' ||
    t === 'parallelforeach' ||
    t === 'switch' ||
    t === 'pick' ||
    t === 'pickbranch' ||
    t === 'delay' ||
    t === 'break' ||
    t === 'continue' ||
    t === 'interruptibledowhile' ||
    t === 'interruptiblewhile'
  ) {
    return 'control';
  }
  if (t === 'flowchart' || t === 'flowdecision' || t === 'flowswitch' || t === 'flowstep') {
    return 'flowchart';
  }
  if (t === 'statemachine' || t === 'state' || t === 'transition') {
    return 'statemachine';
  }
  if (
    t === 'trycatch' ||
    t === 'throw' ||
    t === 'rethrow' ||
    t === 'retryscope' ||
    t === 'globalhandler' ||
    t === 'terminatesworkflow' ||
    t === 'terminateworkflow'
  ) {
    return 'error';
  }
  if (
    t.startsWith('nclick') ||
    t.startsWith('ntypeinto') ||
    t.startsWith('ngettext') ||
    t.startsWith('napplicationcard') ||
    t.startsWith('ncheckstate') ||
    t.startsWith('nhover') ||
    t.startsWith('nkeyboardshortcuts') ||
    t.startsWith('nselectitem') ||
    t === 'click' ||
    t === 'typeinto' ||
    t === 'gettext' ||
    t === 'openbrowser' ||
    t === 'browser' ||
    t === 'attachbrowser' ||
    t === 'attachwindow' ||
    t === 'openapplication' ||
    t === 'sendhotkey' ||
    t === 'elementexists' ||
    t === 'findelement' ||
    t === 'takescreenshot'
  ) {
    return 'ui';
  }
  if (
    t === 'assign' ||
    t === 'multipleassign' ||
    t === 'builddatatable' ||
    t === 'adddatarow' ||
    t === 'filterdatatable' ||
    t === 'readrange' ||
    t === 'writerange' ||
    t === 'excelapplicationscope' ||
    t === 'excelprocessscopex' ||
    t === 'useexcelcard' ||
    t === 'deserializejson' ||
    t === 'httpclient' ||
    t === 'addtocollection' ||
    t === 'clearcollection'
  ) {
    return 'data';
  }
  if (
    t.includes('invokeworkflow') ||
    t.includes('invokecode') ||
    t.includes('invokemethod') ||
    t.includes('invokepowershell') ||
    t.includes('runpython')
  ) {
    return 'invoke';
  }
  if (t === 'logmessage' || t === 'writeline' || t === 'messagebox' || t === 'addlogfields') {
    return 'log';
  }
  if (t === 'comment' || t === 'commentout') {
    return 'comment';
  }
  return 'other';
}

function cleanExpr(raw: string): string {
  const s = raw.trim();
  if (s.startsWith('[') && s.endsWith(']') && s.length > 2) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function extractTextExpression(el: Element): string {
  const direct = (el.textContent || '').trim();
  if (direct) return cleanExpr(direct);
  const exprAttr = getAttrByLocalName(el, 'ExpressionText') || getAttrByLocalName(el, 'Value');
  if (exprAttr) return cleanExpr(exprAttr);
  return '';
}

function extractViewStatePoint(el: Element): { x: number; y: number } | null {
  const children = Array.from(el.children);
  for (const ch of children) {
    const ln = localName(ch);
    if (ln.endsWith('ViewState') || ln === 'WorkflowViewStateService.ViewState') {
      const points = Array.from(ch.getElementsByTagName('*'));
      for (const p of points) {
        const key = getAttrByLocalName(p, 'Key');
        if (key === 'ShapeLocation' || key === 'FlowCanvasStartLocation') {
          const text = (p.textContent || '').trim();
          const parts = text.split(',').map((n) => Number(n.trim()));
          if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
            return { x: parts[0], y: parts[1] };
          }
        }
      }
    }
  }
  return null;
}

function isPropertyElement(el: Element, parentTag: string): boolean {
  const ln = localName(el);
  return ln.includes('.') || ln === `${parentTag}.Variables`;
}

function isActivityElement(el: Element): boolean {
  const ln = localName(el);
  if (ln.includes('.')) return false;
  if (SKIP_TAGS.has(ln)) return false;
  return true;
}

export function parseUiPathXaml(xmlText: string, fallbackName = 'Workflow.xaml'): ParsedXamlWorkflow {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const parseErr = doc.getElementsByTagName('parsererror')[0];
    if (parseErr) {
      return {
        ok: false,
        error: parseErr.textContent?.slice(0, 240) || 'XML inválido',
        workflowName: fallbackName,
        rootKind: 'Activity',
        arguments: [],
        allVariables: [],
        rootActivity: null,
        totalActivities: 0
      };
    }

    const root = doc.documentElement;
    if (!root) {
      return {
        ok: false,
        error: 'Documento XAML vazio',
        workflowName: fallbackName,
        rootKind: 'Activity',
        arguments: [],
        allVariables: [],
        rootActivity: null,
        totalActivities: 0
      };
    }

    const xClass = getAttrByLocalName(root, 'Class');
    const workflowName = xClass || fallbackName.replace(/\.xaml$/i, '');

    // 1. Parse x:Members -> Arguments
    const args: XamlArgument[] = [];
    for (const child of Array.from(root.children)) {
      if (localName(child) === 'Members') {
        for (const prop of Array.from(child.children)) {
          if (localName(prop) !== 'Property') continue;
          const name = getAttrByLocalName(prop, 'Name') || 'Argument';
          const rawType = getAttrByLocalName(prop, 'Type') || 'Object';
          let direction: XamlArgument['direction'] = 'Property';
          if (rawType.startsWith('InOutArgument(')) direction = 'InOut';
          else if (rawType.startsWith('InArgument(')) direction = 'In';
          else if (rawType.startsWith('OutArgument(')) direction = 'Out';
          args.push({
            name,
            direction,
            type: formatClrType(rawType),
            annotation: getAttrByLocalName(prop, 'AnnotationText')
          });
        }
      }
    }

    let idCounter = 0;
    const nextId = (prefix = 'act') => `${prefix}_${++idCounter}`;
    const allVariables: XamlVariable[] = [];
    let totalActivities = 0;

    const parseVariablesInElement = (el: Element, scopeName: string): XamlVariable[] => {
      const vars: XamlVariable[] = [];
      for (const ch of Array.from(el.children)) {
        if (localName(ch).endsWith('.Variables')) {
          for (const v of Array.from(ch.children)) {
            if (localName(v) !== 'Variable') continue;
            const name = getAttrByLocalName(v, 'Name') || 'var';
            const rawType = getAttrByLocalName(v, 'TypeArguments') || 'Object';
            let defaultValue = getAttrByLocalName(v, 'Default');
            if (!defaultValue) {
              const defEl = Array.from(v.children).find((c) => localName(c).endsWith('.Default'));
              if (defEl) defaultValue = extractTextExpression(defEl);
            }
            const parsed: XamlVariable = {
              name,
              type: formatClrType(rawType),
              defaultValue: defaultValue ? cleanExpr(defaultValue) : undefined,
              scope: scopeName
            };
            vars.push(parsed);
            allVariables.push(parsed);
          }
        }
      }
      return vars;
    };

    const parseFlowchart = (el: Element): FlowchartGraph => {
      const refMap = new Map<string, string>(); // __ReferenceID0 -> graphNode.id
      const graphNodes: FlowchartGraphNode[] = [];
      const links: FlowchartLink[] = [];
      const visitedElements = new Set<Element>();

      const registerFlowNode = (flowEl: Element): string | null => {
        if (visitedElements.has(flowEl)) {
          const existingRef = getAttrByLocalName(flowEl, 'Name');
          return existingRef ? (refMap.get(existingRef) ?? null) : null;
        }
        visitedElements.add(flowEl);

        const ln = localName(flowEl);
        if (ln === 'Reference') {
          const refKey = (flowEl.textContent || '').trim();
          return refKey ? (refMap.get(refKey) ?? `ref:${refKey}`) : null;
        }

        const refName = getAttrByLocalName(flowEl, 'Name');
        const pt = extractViewStatePoint(flowEl);
        const nodeId = nextId('flow');
        if (refName) refMap.set(refName, nodeId);

        if (ln === 'FlowStep') {
          const innerActivityEl = Array.from(flowEl.children).find(isActivityElement);
          const innerActivity = innerActivityEl ? parseActivity(innerActivityEl) : undefined;
          graphNodes.push({
            id: nodeId,
            refName,
            kind: 'step',
            displayName: innerActivity?.displayName || getAttrByLocalName(flowEl, 'DisplayName') || 'Step',
            x: pt?.x ?? 0,
            y: pt?.y ?? 0,
            activity: innerActivity
          });

          const nextContainer = Array.from(flowEl.children).find((c) => localName(c) === 'FlowStep.Next');
          if (nextContainer) {
            const nextChild = Array.from(nextContainer.children)[0];
            if (nextChild) {
              const targetId = registerFlowNode(nextChild);
              if (targetId) links.push({ fromId: nodeId, toId: targetId, kind: 'Next' });
            }
          }
          return nodeId;
        }

        if (ln === 'FlowDecision') {
          let cond = getAttrByLocalName(flowEl, 'Condition');
          if (!cond) {
            const condEl = Array.from(flowEl.children).find((c) => localName(c) === 'FlowDecision.Condition');
            if (condEl) cond = extractTextExpression(condEl);
          }
          const trueLabel = getAttrByLocalName(flowEl, 'TrueLabel') || 'True';
          const falseLabel = getAttrByLocalName(flowEl, 'FalseLabel') || 'False';
          graphNodes.push({
            id: nodeId,
            refName,
            kind: 'decision',
            displayName: getAttrByLocalName(flowEl, 'DisplayName') || 'Flow Decision',
            condition: cond ? cleanExpr(cond) : undefined,
            x: pt?.x ?? 0,
            y: pt?.y ?? 0
          });
          totalActivities++;

          const trueEl = Array.from(flowEl.children).find((c) => localName(c) === 'FlowDecision.True');
          if (trueEl && trueEl.children[0]) {
            const tid = registerFlowNode(trueEl.children[0]);
            if (tid) links.push({ fromId: nodeId, toId: tid, kind: 'True', label: trueLabel });
          }
          const falseEl = Array.from(flowEl.children).find((c) => localName(c) === 'FlowDecision.False');
          if (falseEl && falseEl.children[0]) {
            const fid = registerFlowNode(falseEl.children[0]);
            if (fid) links.push({ fromId: nodeId, toId: fid, kind: 'False', label: falseLabel });
          }
          return nodeId;
        }

        if (ln === 'FlowSwitch') {
          let expr = getAttrByLocalName(flowEl, 'Expression');
          if (!expr) {
            const exprEl = Array.from(flowEl.children).find((c) => localName(c) === 'FlowSwitch.Expression');
            if (exprEl) expr = extractTextExpression(exprEl);
          }
          graphNodes.push({
            id: nodeId,
            refName,
            kind: 'switch',
            displayName: getAttrByLocalName(flowEl, 'DisplayName') || 'Flow Switch',
            expression: expr ? cleanExpr(expr) : undefined,
            x: pt?.x ?? 0,
            y: pt?.y ?? 0
          });
          totalActivities++;

          for (const ch of Array.from(flowEl.children)) {
            const chLn = localName(ch);
            if (chLn === 'FlowSwitch.Default' && ch.children[0]) {
              const did = registerFlowNode(ch.children[0]);
              if (did) links.push({ fromId: nodeId, toId: did, kind: 'Default', label: 'Default' });
            } else if (chLn === 'FlowStep' || chLn === 'FlowDecision' || chLn === 'FlowSwitch' || chLn === 'Reference') {
              const caseKey = getAttrByLocalName(ch, 'Key') || 'Case';
              const cid = registerFlowNode(ch);
              if (cid) links.push({ fromId: nodeId, toId: cid, kind: 'Case', label: caseKey });
            }
          }
          return nodeId;
        }

        return null;
      };

      let startNodeId: string | undefined;
      for (const ch of Array.from(el.children)) {
        const chLn = localName(ch);
        if (chLn === 'Flowchart.StartNode' && ch.children[0]) {
          startNodeId = registerFlowNode(ch.children[0]) || undefined;
        } else if (chLn === 'FlowStep' || chLn === 'FlowDecision' || chLn === 'FlowSwitch') {
          registerFlowNode(ch);
        }
      }

      // Resolve deferred ref: links
      for (const link of links) {
        if (link.toId.startsWith('ref:')) {
          const resolved = refMap.get(link.toId.slice(4));
          if (resolved) link.toId = resolved;
        }
      }
      if (startNodeId?.startsWith('ref:')) {
        startNodeId = refMap.get(startNodeId.slice(4)) ?? startNodeId;
      }

      // Auto-layout fallback if all nodes are at (0,0)
      const hasCoords = graphNodes.some((n) => n.x !== 0 || n.y !== 0);
      if (!hasCoords) {
        graphNodes.forEach((n, idx) => {
          n.x = 220 + (idx % 2) * 240;
          n.y = 90 + Math.floor(idx / 2) * 120;
        });
      }

      return { kind: 'Flowchart', startNodeId, nodes: graphNodes, links };
    };

    const parseStateMachine = (el: Element): FlowchartGraph => {
      const refMap = new Map<string, string>();
      const graphNodes: FlowchartGraphNode[] = [];
      const links: FlowchartLink[] = [];
      const stateEls: Element[] = [];

      const collectState = (st: Element): string => {
        const existingRef = getAttrByLocalName(st, 'Name');
        if (existingRef && refMap.has(existingRef)) return refMap.get(existingRef)!;
        const id = nextId('state');
        if (existingRef) refMap.set(existingRef, id);
        const pt = extractViewStatePoint(st);
        const isFinal = getAttrByLocalName(st, 'IsFinal') === 'True';
        const activity = parseActivity(st);
        graphNodes.push({
          id,
          refName: existingRef,
          kind: isFinal ? 'finalState' : 'state',
          displayName: activity.displayName,
          annotation: activity.annotation,
          hasEntry: activity.slots.some((s) => s.kind === 'entry' && s.nodes.length > 0),
          hasExit: activity.slots.some((s) => s.kind === 'exit' && s.nodes.length > 0),
          x: pt?.x ?? 0,
          y: pt?.y ?? 0,
          activity
        });
        stateEls.push(st);
        return id;
      };

      let startNodeId: string | undefined;
      for (const ch of Array.from(el.children)) {
        const chLn = localName(ch);
        if (chLn === 'StateMachine.InitialState' && ch.children[0]) {
          const init = ch.children[0];
          if (localName(init) === 'Reference') {
            startNodeId = `ref:${(init.textContent || '').trim()}`;
          } else if (localName(init) === 'State') {
            startNodeId = collectState(init);
          }
        } else if (chLn === 'State') {
          collectState(ch);
        }
      }

      // Parse transitions on each state
      for (const st of stateEls) {
        const fromRef = getAttrByLocalName(st, 'Name');
        const fromId = fromRef ? refMap.get(fromRef) : undefined;
        if (!fromId) continue;
        const transContainer = Array.from(st.children).find((c) => localName(c) === 'State.Transitions');
        if (!transContainer) continue;
        for (const tr of Array.from(transContainer.children)) {
          if (localName(tr) !== 'Transition') continue;
          const label = getAttrByLocalName(tr, 'DisplayName') || 'Transition';
          const toAttr = getAttrByLocalName(tr, 'To');
          let toId: string | undefined;
          if (toAttr) {
            const cleaned = toAttr.replace(/^\{x:Reference\s+([^}]+)\}$/, '$1').trim();
            toId = refMap.get(cleaned) ?? `ref:${cleaned}`;
          } else {
            const toEl = Array.from(tr.children).find((c) => localName(c) === 'Transition.To');
            if (toEl && toEl.children[0]) {
              const target = toEl.children[0];
              if (localName(target) === 'Reference') {
                const key = (target.textContent || '').trim();
                toId = refMap.get(key) ?? `ref:${key}`;
              } else if (localName(target) === 'State') {
                toId = collectState(target);
              }
            }
          }
          if (toId) links.push({ fromId, toId, kind: 'To', label });
        }
      }

      for (const link of links) {
        if (link.toId.startsWith('ref:')) {
          const resolved = refMap.get(link.toId.slice(4));
          if (resolved) link.toId = resolved;
        }
      }
      if (startNodeId?.startsWith('ref:')) {
        startNodeId = refMap.get(startNodeId.slice(4)) ?? startNodeId;
      }

      const hasCoords = graphNodes.some((n) => n.x !== 0 || n.y !== 0);
      if (!hasCoords) {
        graphNodes.forEach((n, idx) => {
          n.x = 180 + (idx % 3) * 240;
          n.y = 80 + Math.floor(idx / 3) * 140;
        });
      }

      return { kind: 'StateMachine', startNodeId, nodes: graphNodes, links };
    };

    const parseActivity = (el: Element): XamlActivityNode => {
      totalActivities++;
      const tag = localName(el);
      const displayName = getAttrByLocalName(el, 'DisplayName') || tag;
      const idRef = getAttrByLocalName(el, 'IdRef');
      const annotation = getAttrByLocalName(el, 'AnnotationText');
      const category = classifyActivity(tag);
      const variables = parseVariablesInElement(el, displayName);
      const properties: XamlProperty[] = [];
      const slots: XamlSlot[] = [];

      // Collect concise attributes as properties
      for (let i = 0; i < el.attributes.length; i++) {
        const attr = el.attributes[i];
        const ln = attr.localName || attr.name.split(':').pop() || attr.name;
        if (SKIP_ATTRS.has(ln) || attr.name.startsWith('xmlns') || attr.name.includes('WorkflowViewState')) {
          continue;
        }
        const val = cleanExpr(attr.value);
        if (val && val !== '{x:Null}') {
          properties.push({ name: ln, value: val });
        }
      }

      if (tag === 'Flowchart') {
        const flowchart = parseFlowchart(el);
        return {
          id: nextId('act'),
          idRef,
          tag,
          displayName,
          category,
          annotation,
          properties,
          variables,
          slots,
          flowchart
        };
      }

      if (tag === 'StateMachine') {
        const flowchart = parseStateMachine(el);
        return {
          id: nextId('act'),
          idRef,
          tag,
          displayName,
          category,
          annotation,
          properties,
          variables,
          slots,
          flowchart
        };
      }

      const directChildren: XamlActivityNode[] = [];

      for (const ch of Array.from(el.children)) {
        const chLn = localName(ch);

        if (SKIP_TAGS.has(chLn) || chLn.endsWith('.Variables') || chLn.endsWith('.ViewState')) {
          continue;
        }

        // Handle property elements (e.g., If.Then, If.Else, TryCatch.Try, TryCatch.Catches, Assign.To, Assign.Value, ForEach.Body)
        if (isPropertyElement(ch, tag)) {
          const propName = chLn.split('.').pop() || chLn;

          if (propName === 'Then') {
            const nested = Array.from(ch.children).filter(isActivityElement).map(parseActivity);
            slots.push({ label: 'Then', kind: 'then', nodes: nested });
            continue;
          }
          if (propName === 'Else') {
            const nested = Array.from(ch.children).filter(isActivityElement).map(parseActivity);
            slots.push({ label: 'Else', kind: 'else', nodes: nested });
            continue;
          }
          if (propName === 'ElseIfs') {
            for (const block of Array.from(ch.children)) {
              const cond = getAttrByLocalName(block, 'Condition') || '';
              const body = Array.from(block.children)
                .flatMap((b) => (localName(b).endsWith('.Then') ? Array.from(b.children) : [b]))
                .filter(isActivityElement)
                .map(parseActivity);
              slots.push({
                label: cond ? `Else If (${cleanExpr(cond)})` : 'Else If',
                kind: 'elseif',
                nodes: body
              });
            }
            continue;
          }
          if (propName === 'Try') {
            const nested = Array.from(ch.children).filter(isActivityElement).map(parseActivity);
            slots.push({ label: 'Try', kind: 'try', nodes: nested });
            continue;
          }
          if (propName === 'Catches') {
            for (const c of Array.from(ch.children)) {
              if (localName(c) !== 'Catch') continue;
              const exType = formatClrType(getAttrByLocalName(c, 'TypeArguments') || 'Exception');
              const catchNodes: XamlActivityNode[] = [];
              for (const sub of Array.from(c.children)) {
                if (localName(sub) === 'ActivityAction') {
                  for (const actEl of Array.from(sub.children).filter(isActivityElement)) {
                    catchNodes.push(parseActivity(actEl));
                  }
                } else if (isActivityElement(sub)) {
                  catchNodes.push(parseActivity(sub));
                }
              }
              slots.push({ label: `Catch (${exType})`, kind: 'catch', nodes: catchNodes });
            }
            continue;
          }
          if (propName === 'Finally') {
            const nested = Array.from(ch.children).filter(isActivityElement).map(parseActivity);
            slots.push({ label: 'Finally', kind: 'finally', nodes: nested });
            continue;
          }
          if (propName === 'Body' || propName === 'Action' || propName === 'ActivityBody') {
            const bodyNodes: XamlActivityNode[] = [];
            for (const sub of Array.from(ch.children)) {
              if (localName(sub) === 'ActivityAction' || localName(sub) === 'ActivityFunc') {
                // Capture DelegateInArgument Name (e.g. "Row", "Sheet", "currentItem") for ForEach / ForEachRow
                for (const argContainer of Array.from(sub.children)) {
                  if (localName(argContainer).endsWith('.Argument')) {
                    const deg = Array.from(argContainer.children)[0];
                    const itemName = deg ? getAttrByLocalName(deg, 'Name') : undefined;
                    if (itemName) {
                      properties.push({ name: 'ItemName', value: itemName });
                    }
                  }
                }
                for (const inner of Array.from(sub.children).filter(isActivityElement)) {
                  bodyNodes.push(parseActivity(inner));
                }
              } else if (isActivityElement(sub)) {
                bodyNodes.push(parseActivity(sub));
              }
            }
            if (bodyNodes.length > 0) {
              slots.push({ label: 'Body', kind: 'body', nodes: bodyNodes });
            }
            continue;
          }
          if (propName === 'Entry' || propName === 'Exit') {
            const nested = Array.from(ch.children).filter(isActivityElement).map(parseActivity);
            if (nested.length > 0) {
              slots.push({ label: propName, kind: propName === 'Entry' ? 'entry' : 'exit', nodes: nested });
            }
            continue;
          }
          if (propName === 'Default') {
            const nested = Array.from(ch.children).filter(isActivityElement).map(parseActivity);
            if (nested.length > 0) {
              slots.push({ label: 'Default', kind: 'default', nodes: nested });
            }
            continue;
          }
          if (propName === 'AssignOperations') {
            // MultipleAssign operations
            const ops: string[] = [];
            for (const op of Array.from(ch.children)) {
              const toEl = Array.from(op.children).find((c) => localName(c).endsWith('.To'));
              const valEl = Array.from(op.children).find((c) => localName(c).endsWith('.Value'));
              const t = toEl ? extractTextExpression(toEl) : getAttrByLocalName(op, 'To') || '';
              const v = valEl ? extractTextExpression(valEl) : getAttrByLocalName(op, 'Value') || '';
              if (t || v) ops.push(`${t} = ${v}`);
            }
            if (ops.length > 0) {
              properties.push({ name: 'Assigns', value: ops.join(' ; ') });
            }
            continue;
          }

          // Scalar / expression child property (To, Value, Condition, Expression, Message, Target, etc.)
          const exprVal = extractTextExpression(ch);
          if (exprVal && exprVal.length <= 240) {
            properties.push({ name: propName, value: exprVal });
          } else {
            // Check if it contains nested activities
            const nested = Array.from(ch.children).filter(isActivityElement).map(parseActivity);
            if (nested.length > 0) {
              slots.push({ label: propName, kind: 'branch', nodes: nested });
            }
          }
          continue;
        }

        // Direct child activities (e.g. inside Sequence, Switch cases, Parallel)
        if (isActivityElement(ch)) {
          const caseKey = getAttrByLocalName(ch, 'Key');
          if (tag === 'Switch' && caseKey) {
            slots.push({ label: `Case "${caseKey}"`, kind: 'case', nodes: [parseActivity(ch)] });
          } else {
            directChildren.push(parseActivity(ch));
          }
        }
      }

      if (directChildren.length > 0) {
        slots.unshift({ label: 'Activities', kind: 'body', nodes: directChildren });
      }

      return {
        id: nextId('act'),
        idRef,
        tag,
        displayName,
        category,
        annotation,
        properties,
        variables,
        slots
      };
    };

    // Find the main root activity element inside <Activity>
    const rootTag = localName(root);
    let rootActivity: XamlActivityNode | null = null;
    if (rootTag === 'Activity') {
      const firstActivity = Array.from(root.children).find(isActivityElement);
      if (firstActivity) {
        rootActivity = parseActivity(firstActivity);
      }
    } else {
      rootActivity = parseActivity(root);
    }

    const rootKind: ParsedXamlWorkflow['rootKind'] =
      rootActivity?.tag === 'Sequence'
        ? 'Sequence'
        : rootActivity?.tag === 'Flowchart'
          ? 'Flowchart'
          : rootActivity?.tag === 'StateMachine'
            ? 'StateMachine'
            : 'Activity';

    return {
      ok: true,
      workflowName,
      rootKind,
      arguments: args,
      allVariables,
      rootActivity,
      totalActivities
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      workflowName: fallbackName,
      rootKind: 'Activity',
      arguments: [],
      allVariables: [],
      rootActivity: null,
      totalActivities: 0
    };
  }
}
