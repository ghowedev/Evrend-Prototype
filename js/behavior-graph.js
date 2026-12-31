const STORAGE_KEY = 'evrend.behaviorGraph.v1';

function registerNodes() {
  if (LiteGraph.registered_node_types?.['evrend/start']) return;
  const base = (node, title, color, outputs = ['Next']) => {
    node.title = title; node.color = color; node.bgcolor = '#182433'; node.boxcolor = color;
    if (node.type !== 'evrend/start' && node.type !== 'evrend/phase') node.addInput('In', 'flow');
    outputs.forEach(name => node.addOutput(name, 'flow'));
    node.size = [300, 132]; node.properties = node.properties || {};
  };
  function Start() { base(this, 'START', '#657d91'); }
  function AutoAttacks() {
    base(this, 'AUTO ATTACKS', '#4f8eaa');
    this.properties = { duration: 0, doubleAttack: false, attackStyle: 'Random' };
    this.addWidget('number', 'Duration', 0, v => this.properties.duration = Math.max(0, Number(v) || 0), { min: 0, max: 300, step: 1 });
    this.addWidget('toggle', 'Double attack', false, v => this.properties.doubleAttack = !!v);
    this.addWidget('combo', 'Style', 'Random', v => this.properties.attackStyle = v, { values: ['Random', 'Physical', 'Magic', 'Destroyable projectile'] });
  }
  function DestroyableAuto() {
    base(this, 'DESTROYABLE AUTO', '#c49a45');
    this.properties = { duration: 0 };
    this.addWidget('number', 'Duration', 0, v => this.properties.duration = Math.max(0, Number(v) || 0), { min: 0, max: 300, step: 1 });
  }
  function ActionEvents() {
    base(this, 'ACTION EVENTS', '#9b79c5');
    this.properties = { duration: 0, variant: 'Random' };
    this.addWidget('number', 'Duration (s)', 0, v => this.properties.duration = Math.max(0, Number(v) || 0), { min: 0, max: 300, step: 1 });
    this.addWidget('combo', 'Variant', 'Random', v => this.properties.variant = v, { values: ['Random', 'A', 'B'] });
  }
  function MoveAttack() {
    base(this, 'MOVE ATTACK', '#b58a56');
    this.properties = { duration: 0 };
    this.addWidget('number', 'Duration (s)', 0, v => this.properties.duration = Math.max(0, Number(v) || 0), { min: 0, max: 300, step: 1 });
  }
  function WaitNode() {
    base(this, 'WAIT', '#6f8c9d');
    this.properties = { duration: 2 };
    this.addWidget('number', 'Duration', 2, v => this.properties.duration = Math.max(0, Number(v) || 0), { min: 0, max: 300, step: .25 });
  }
  function Condition() {
    base(this, 'CONDITION', '#b18b58', ['True', 'False']);
    this.properties = { rule: 'Health below 50%' };
    this.addWidget('combo', 'Rule', 'Health below 50%', v => this.properties.rule = v, { values: ['Health below 50%', 'Health below 25%', 'Player in range', 'Player health below 50%', 'Target alive'] });
  }
  function RandomBranch() {
    base(this, 'RANDOM BRANCH', '#9a79bb', ['Choice A', 'Choice B']);
    this.properties = { chanceA: 50 };
    this.addWidget('number', 'A chance %', 50, v => this.properties.chanceA = Math.max(0, Math.min(100, Number(v) || 0)), { min: 0, max: 100, step: 5 });
  }
  function LoopNode() {
    base(this, 'LOOP', '#6d9a7e', ['Repeat', 'Done']);
    this.properties = { iterations: 3 };
    this.addWidget('number', 'Repeat count', 3, v => this.properties.iterations = Math.max(1, Math.floor(Number(v) || 1)), { min: 1, max: 99, step: 1 });
  }
  function PhaseTrigger() {
    base(this, 'PHASE TRIGGER', '#b66f61', ['Phase activated']);
    this.properties = { threshold: 50, phaseName: 'Phase 2' };
    this.addWidget('text', 'Phase name', 'Phase 2', v => this.properties.phaseName = v);
    this.addWidget('number', 'HP threshold', 50, v => this.properties.threshold = Math.max(1, Math.min(99, Number(v) || 50)), { min: 1, max: 99, step: 1 });
  }
  [
    ['evrend/start', Start], ['evrend/auto_attack', AutoAttacks], ['evrend/destroyable_auto', DestroyableAuto],
    ['evrend/action_event', ActionEvents], ['evrend/move_attack', MoveAttack],
    ['evrend/wait', WaitNode], ['evrend/condition', Condition],
    ['evrend/random', RandomBranch], ['evrend/loop', LoopNode],
    ['evrend/phase', PhaseTrigger]
  ].forEach(([name, ctor]) => LiteGraph.registerNodeType(name, ctor));
}

function makeDefaultGraph(graph) {
  graph.clear();
  const start = LiteGraph.createNode('evrend/start');
  const auto = LiteGraph.createNode('evrend/auto_attack');
  graph.add(start); graph.add(auto);
  start.pos = [80, 170]; auto.pos = [390, 150];
  start.connect(0, auto, 0);
}

function createRuntime(getGraphData) {
  let enabled = true, activeNodeId = null, elapsed = 0;
  let phaseTriggered = new Set(), loopCounts = new Map(), lastCommand = null;
  const findNode = (data, id) => data.nodes.find(n => n.id === id);
  function targetFor(data, node, outputIndex = 0) {
    if (!node) return null;
    const outputLinks = node.outputs?.[outputIndex]?.links || [];
    const rawLinks = Array.isArray(data.links) ? data.links : Object.values(data.links || {});
    const links = rawLinks.map(item => {
      if (Array.isArray(item)) return {
        id: item[0], origin_id: item[1], origin_slot: item[2],
        target_id: item[3], target_slot: item[4], type: item[5]
      };
      if (item && typeof item === 'object') return {
        id: item.id, origin_id: item.origin_id ?? item.originId,
        origin_slot: item.origin_slot ?? item.originSlot,
        target_id: item.target_id ?? item.targetId,
        target_slot: item.target_slot ?? item.targetSlot, type: item.type
      };
      return null;
    }).filter(item => item && item.target_id != null);
    const matchingOutput = links.find(item =>
      String(item.origin_id) === String(node.id) &&
      (item.origin_slot == null || Number(item.origin_slot) === outputIndex) &&
      (outputLinks.length === 0 || outputLinks.some(id => String(id) === String(item.id)))
    );
    if (matchingOutput) return matchingOutput.target_id;
    const referencedLink = links.find(item =>
      outputLinks.some(id => String(id) === String(item.id)) &&
      (item.origin_id == null || String(item.origin_id) === String(node.id))
    );
    return referencedLink?.target_id ?? null;
  }
  function evaluate(rule, context) {
    if (rule === 'Health below 50%') return context.enemyHp / Math.max(1, context.enemyMaxHp) < .5;
    if (rule === 'Health below 25%') return context.enemyHp / Math.max(1, context.enemyMaxHp) < .25;
    if (rule === 'Player health below 50%') return context.playerHp / Math.max(1, context.playerMaxHp) < .5;
    if (rule === 'Player in range') return context.distance <= 180;
    if (rule === 'Target alive') return context.enemyHp > 0;
    return false;
  }
  function reset() { activeNodeId = null; elapsed = 0; phaseTriggered.clear(); loopCounts.clear(); lastCommand = null; }
  function update(dt, context) {
    if (!enabled) return null;
    const data = getGraphData();
    if (!data?.nodes?.length) return null;
    if (activeNodeId == null) {
      const start = data.nodes.find(n => n.type === 'evrend/start');
      activeNodeId = start?.id ?? data.nodes.find(n => n.type !== 'evrend/phase')?.id ?? null;
    }
    // Phase triggers are persistent one-way transitions and can interrupt a running behavior.
    const phaseNodes = data.nodes.filter(n => n.type === 'evrend/phase' && !phaseTriggered.has(n.id))
      .sort((a, b) => (b.properties?.threshold ?? 50) - (a.properties?.threshold ?? 50));
    const phase = phaseNodes.find(n => context.enemyHp / Math.max(1, context.enemyMaxHp) * 100 < (n.properties?.threshold ?? 50));
    if (phase) {
      phaseTriggered.add(phase.id);
      activeNodeId = targetFor(data, phase, 0);
      elapsed = 0;
    }
    let guard = 0;
    while (activeNodeId != null && guard++ < 32) {
      const node = findNode(data, activeNodeId);
      if (!node) { activeNodeId = null; break; }
      const props = node.properties || {};
      if (node.type === 'evrend/start') {
        activeNodeId = targetFor(data, node, 0); elapsed = 0; continue;
      }
      if (node.type === 'evrend/condition') {
        activeNodeId = targetFor(data, node, evaluate(props.rule, context) ? 0 : 1); elapsed = 0; continue;
      }
      if (node.type === 'evrend/random') {
        const chance = Math.max(0, Math.min(100, props.chanceA ?? 50));
        activeNodeId = targetFor(data, node, Math.random() * 100 < chance ? 0 : 1); elapsed = 0; continue;
      }
      if (node.type === 'evrend/loop') {
        const count = loopCounts.get(node.id) || 0;
        if (count < Math.max(1, props.iterations || 1)) {
          loopCounts.set(node.id, count + 1); activeNodeId = targetFor(data, node, 0);
        } else {
          loopCounts.delete(node.id); activeNodeId = targetFor(data, node, 1);
        }
        elapsed = 0; continue;
      }
      if (node.type === 'evrend/wait') {
        elapsed += dt;
        if (elapsed >= Math.max(0, props.duration || 0)) {
          activeNodeId = targetFor(data, node, 0); elapsed = 0; continue;
        }
        return { mode: 'idle', nodeId: node.id };
      }
      if (node.type === 'evrend/auto_attack' || node.type === 'evrend/destroyable_auto' || node.type === 'evrend/action_event' || node.type === 'evrend/move_attack') {
        const mode = (node.type === 'evrend/auto_attack' || node.type === 'evrend/destroyable_auto') ? 'auto' : node.type === 'evrend/action_event' ? 'events' : 'move';
        const command = {
          mode, nodeId: node.id,
          forcedAttack: node.type === 'evrend/destroyable_auto' ? 'D' : node.type === 'evrend/action_event' ? (props.variant === 'Random' ? null : props.variant) : node.type === 'evrend/auto_attack' ? (props.attackStyle === 'Physical' ? 'C' : props.attackStyle === 'Magic' ? 'M' : props.attackStyle === 'Destroyable projectile' ? 'D' : null) : null,
          doubleAttack: node.type === 'evrend/auto_attack' && !!props.doubleAttack
        };
        if (lastCommand?.nodeId !== node.id) elapsed = 0;
        lastCommand = command;
        const duration = Math.max(0, props.duration || 0);
        if (duration > 0) {
          elapsed += dt;
          if (elapsed >= duration) { activeNodeId = targetFor(data, node, 0); elapsed = 0; continue; }
        }
        return command;
      }
      activeNodeId = targetFor(data, node, 0); elapsed = 0;
    }
    return { mode: 'idle', nodeId: null };
  }
  let status = { state: 'waiting', nodeId: null, nodeTitle: '—', mode: '—', detail: 'Runtime initialized' };
  function updateWithStatus(dt, context) {
    const command = update(dt, context);
    const data = getGraphData();
    const node = activeNodeId == null ? null : findNode(data, activeNodeId);
    const mode = command?.mode || (node?.type === 'evrend/wait' ? 'idle' : '—');
    status = {
      state: !enabled ? 'disabled' : command ? (command.mode === 'idle' ? 'waiting' : 'running') : activeNodeId == null ? 'stopped' : 'idle',
      nodeId: activeNodeId,
      nodeTitle: node?.title || (activeNodeId == null ? 'No active node' : 'Unknown node'),
      mode,
      detail: command ? (command.mode === 'idle' ? 'Waiting' : 'Executing') : (activeNodeId == null ? 'No reachable node' : 'No behavior command')
    };
    return command;
  }
  return { update: updateWithStatus, reset, getStatus: () => status,
    setEnabled(value) { enabled = !!value; if (enabled) reset(); },
    isEnabled() { return enabled; } };
}

export function initializeBehaviorGraph({ onPauseChange, onManualControl }) {
  if (!window.LiteGraph || !window.LGraph || !window.LGraphCanvas) {
    console.warn('LiteGraph failed to load; NPC behavior graph is unavailable.');
    return { update: () => null, setEnabled: () => {}, resetRuntime: () => {}, isEnabled: () => false, getStatus: () => ({ state: 'unavailable', nodeTitle: 'LiteGraph failed to load', mode: '—' }) };
  }
  registerNodes();
  const graph = new LGraph();
  const PRESETS_KEY = 'evrend.behaviorGraph.presets.v1';
  const ACTIVE_KEY = 'evrend.behaviorGraph.activePreset.v1';
  const makeDefaultData = () => { const temp = new LGraph(); makeDefaultGraph(temp); return temp.serialize(); };
  let behaviorPresets = { Default: makeDefaultData() };
  try {
    const stored = JSON.parse(localStorage.getItem(PRESETS_KEY) || 'null');
    if (stored && typeof stored === 'object' && stored.presets) {
      for (const [name, data] of Object.entries(stored.presets)) if (name.trim() && data?.nodes?.length) behaviorPresets[name] = data;
    } else {
      const legacy = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (legacy?.nodes?.length) behaviorPresets.Default = legacy;
    }
  } catch (error) { console.warn('Could not read behavior presets.', error); }
  let activePreset = localStorage.getItem(ACTIVE_KEY) || 'Default';
  if (!behaviorPresets[activePreset]) activePreset = 'Default';
  graph.configure(behaviorPresets[activePreset]);
  const runtime = createRuntime(() => graph.serialize());

  const openButton = document.getElementById('behavior-graph-open');
  const overlay = document.createElement('div');
  overlay.id = 'behavior-graph-overlay';
  overlay.innerHTML = `
    <section class="behavior-window" role="dialog" aria-modal="true" aria-label="NPC Behavior Graph">
      <header class="behavior-titlebar"><div><strong>EVREND / BEHAVIOR GRAPH</strong><span>NPC logic editor</span></div><div class="behavior-actions"><label class="behavior-preset-label">Preset<select class="behavior-preset-select" aria-label="Active behavior preset"></select></label><button type="button" data-action="save">Save</button><button type="button" data-action="save-as">Save As</button><button type="button" data-action="export">Export</button><button type="button" data-action="import">Import</button><button type="button" data-action="close" aria-label="Close editor">×</button></div></header>
      <div class="behavior-body">
        <aside class="behavior-library"><div class="behavior-label">ADD NODE</div>
          <button data-node="evrend/auto_attack">⚔ Auto Attacks</button><button data-node="evrend/destroyable_auto">✧ Destroyable Auto</button><button data-node="evrend/action_event">✦ Action Events</button><button data-node="evrend/move_attack">➜ Move Attack</button><button data-node="evrend/wait">◷ Wait</button><button data-node="evrend/condition">◇ Condition</button><button data-node="evrend/random">⑂ Random Branch</button><button data-node="evrend/loop">↻ Loop</button><button data-node="evrend/phase">◉ Phase Trigger</button>
          <p>Scroll to zoom. Drag empty space to pan. Drag sockets to connect nodes. Right-click a node for options.</p>
        </aside>
        <div class="behavior-canvas-wrap"><canvas class="behavior-canvas"></canvas><div class="behavior-canvas-tools"><button data-action="fit">Fit</button><button data-action="zoom-out">−</button><button data-action="zoom-in">+</button></div></div>
        <aside class="behavior-help"><div class="behavior-label">WORKFLOW</div><p><b>Start</b> is the entry point. Connect its output to the first behavior node.</p><p>Action nodes run continuously when duration is 0. Set a duration to advance to the next connected node.</p><p><b>Phase Trigger</b> watches boss health independently. When its threshold is crossed, execution jumps to its connected output and the phase stays activated.</p><p>Condition, Random, and Loop nodes route execution through their output sockets.</p><div class="behavior-runtime-status">GRAPH RUNTIME: ACTIVE</div><div class="behavior-runtime-detail">Node: — · Mode: —</div></aside>
      </div>
      <footer class="behavior-footer"><span class="behavior-node-count">0 nodes</span><span>Edits run when you close the editor. Save & Apply persists them across reloads.</span><span class="behavior-footer-spacer"></span><span class="behavior-status">Ready</span></footer>
      <input class="behavior-file-input" type="file" accept="application/json,.json" hidden>
    </section>`;
  document.body.appendChild(overlay);
  const windowEl = overlay.querySelector('.behavior-window');
  const canvasEl = overlay.querySelector('.behavior-canvas');
  const graphCanvas = new LGraphCanvas(canvasEl, graph);
  graphCanvas.allow_dragcanvas = true; graphCanvas.allow_zoom = true; graphCanvas.show_info = false;

  // Replace LiteGraph's default value prompt with a small in-editor dialog.
  // This gives us reliable select-all behavior for number/text widget editing.
  graphCanvas.prompt = function(title, value, callback) {
    overlay.querySelector('.behavior-value-editor')?.remove();
    const dialog = document.createElement('form');
    dialog.className = 'behavior-value-editor';
    dialog.innerHTML = '<label class="behavior-value-label"></label><input class="behavior-value-input" type="text" autocomplete="off" spellcheck="false"><div class="behavior-value-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Apply</button></div>';
    dialog.querySelector('.behavior-value-label').textContent = title || 'Edit value';
    const input = dialog.querySelector('.behavior-value-input');
    input.value = value == null ? '' : String(value);
    dialog.addEventListener('submit', event => {
      event.preventDefault();
      const next = input.value;
      dialog.remove();
      callback?.(next);
    });
    dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.remove());
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); dialog.remove(); }
    });
    overlay.querySelector('.behavior-window').appendChild(dialog);
    requestAnimationFrame(() => { input.focus(); input.select(); });
    return dialog;
  };
  // LiteGraph creates temporary DOM inputs for editable node widgets. Select the
  // full value on focus so a click can immediately replace the existing value.
  function selectWidgetValue(event) {
    const input = event.target;
    if (!overlay.classList.contains('open') || !(input instanceof HTMLInputElement)) return;
    if (input.type === 'file' || input.type === 'checkbox' || input.type === 'radio') return;
    if (!input.closest?.('#behavior-graph-overlay') && !input.classList.contains('litegraph')) return;
    window.setTimeout(() => {
      if (document.activeElement === input) {
        try { input.select(); } catch {}
      }
    }, 0);
  }
  document.addEventListener('focusin', selectWidgetValue, true);
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof HTMLInputElement) selectWidgetValue(event);
  }, true);
  graphCanvas.clear_background_color = '#0b1119'; graphCanvas.render_canvas_border = false;
  const countEl = overlay.querySelector('.behavior-node-count');
  const statusEl = overlay.querySelector('.behavior-status');
  const presetSelect = overlay.querySelector('.behavior-preset-select');
  function persistPresets() {
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify({ presets: behaviorPresets })); localStorage.setItem(ACTIVE_KEY, activePreset); }
    catch { statusEl.textContent = 'Could not save presets to browser storage'; }
  }
  function refreshPresetSelect() {
    presetSelect.innerHTML = '';
    Object.keys(behaviorPresets).sort((a,b) => a === 'Default' ? -1 : b === 'Default' ? 1 : a.localeCompare(b)).forEach(name => {
      const option = document.createElement('option'); option.value = name; option.textContent = name; presetSelect.append(option);
    });
    presetSelect.value = activePreset;
  }
  function loadPreset(name) {
    if (!behaviorPresets[name]) return;
    graph.configure(behaviorPresets[name]); activePreset = name; runtime.reset(); refresh(); refreshPresetSelect();
    persistPresets(); statusEl.textContent = 'Loaded · ' + name;
  }
  function savePreset() {
    behaviorPresets[activePreset] = graph.serialize(); persistPresets(); statusEl.textContent = 'Saved · ' + activePreset;
  }
  let previousPaused = false;
  const runtimeDetailEl = overlay.querySelector('.behavior-runtime-detail');
  function refresh() { countEl.textContent = graph._nodes.length + ' nodes'; graph._nodes.forEach(node => { node.size[0] = Math.max(node.size[0], 300); node.size[1] = Math.max(node.size[1], 132); }); graphCanvas.setDirty(true, true); }
  function open() {
    previousPaused = !!(window.__evrendIsPaused && window.__evrendIsPaused());
    overlay.classList.add('open');
    onPauseChange(true);
    resize(); graphCanvas.setDirty(true, true);
  }
  function close() { overlay.classList.remove('open'); onPauseChange(previousPaused); }
  openButton?.addEventListener('click', open);
  overlay.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'close') close();
    else if (action === 'fit') graphCanvas.setZoom(.72, [canvasEl.width / 2, canvasEl.height / 2]);
    else if (action === 'zoom-in') graphCanvas.setZoom(Math.min(2, graphCanvas.ds.scale * 1.2), [canvasEl.width / 2, canvasEl.height / 2]);
    else if (action === 'zoom-out') graphCanvas.setZoom(Math.max(.2, graphCanvas.ds.scale / 1.2), [canvasEl.width / 2, canvasEl.height / 2]);
    else if (action === 'save') {
      savePreset(); runtime.setEnabled(true); overlay.querySelector('.behavior-runtime-status').textContent = 'GRAPH RUNTIME: ACTIVE';
    } else if (action === 'save-as') {
      const requested = prompt('Name this behavior preset:', activePreset);
      const name = requested?.trim();
      if (name) { activePreset = name; savePreset(); refreshPresetSelect(); }
    } else if (action === 'export') {
      const payload = { project: 'Evrend', type: 'behavior-graph-presets', version: 1, activePreset, presets: behaviorPresets };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'evrend-behavior-presets.json'; a.click(); URL.revokeObjectURL(url);
    } else if (action === 'import') overlay.querySelector('.behavior-file-input').click();
    else if (button.dataset.node) {
      const node = LiteGraph.createNode(button.dataset.node);
      if (node) { graph.add(node); node.size[0] = 300; node.size[1] = 132; node.pos = [120 + Math.random() * 180, 100 + Math.random() * 240]; graphCanvas.selectNodes([node]); refresh(); }
    }
  });
  overlay.querySelector('.behavior-file-input').addEventListener('change', async event => {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const incoming = data.presets || (Array.isArray(data.nodes) ? { 'Imported': data } : null);
      if (!incoming || typeof incoming !== 'object') throw new Error('Invalid behavior preset file');
      let count = 0;
      for (const [name, preset] of Object.entries(incoming)) {
        if (name.trim() && Array.isArray(preset?.nodes)) { behaviorPresets[name] = preset; count++; }
      }
      if (!count) throw new Error('No valid graphs found');
      const requested = data.activePreset;
      activePreset = requested && behaviorPresets[requested] ? requested : Object.keys(incoming).find(name => behaviorPresets[name]) || activePreset;
      loadPreset(activePreset); statusEl.textContent = 'Imported ' + count + ' preset(s)';
    } catch (error) { statusEl.textContent = 'Import failed · ' + error.message; }
    event.target.value = '';
  });
  let drag = null;
  overlay.querySelector('.behavior-titlebar').addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    const rect = windowEl.getBoundingClientRect(); drag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    overlay.setPointerCapture(event.pointerId);
  });
  overlay.addEventListener('pointermove', event => {
    if (!drag) return;
    windowEl.style.left = Math.max(0, Math.min(window.innerWidth - 260, event.clientX - drag.x)) + 'px';
    windowEl.style.top = Math.max(0, Math.min(window.innerHeight - 120, event.clientY - drag.y)) + 'px';
    windowEl.style.transform = 'none';
  });
  overlay.addEventListener('pointerup', () => drag = null);
  window.addEventListener('keydown', event => {
    if (!overlay.classList.contains('open')) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Delete') return;
    const target = event.target;
    if (target?.isContentEditable || target?.matches?.('input, textarea, select')) return;
    const selected = Object.values(graphCanvas.selected_nodes || {});
    if (!selected.length) return;
    event.preventDefault();
    if (typeof graphCanvas.deleteSelectedNodes === 'function') {
      graphCanvas.deleteSelectedNodes();
    } else {
      selected.forEach(node => graph.remove(node));
      graphCanvas.deselectAllNodes?.();
    }
    refresh();
    statusEl.textContent = `Deleted ${selected.length} node${selected.length === 1 ? '' : 's'}`;
  });
  function resize() {
    const rect = canvasEl.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvasEl.width = Math.max(1, Math.floor(rect.width * dpr)); canvasEl.height = Math.max(1, Math.floor(rect.height * dpr));
    graphCanvas.resize();
  }
  new ResizeObserver(resize).observe(overlay.querySelector('.behavior-canvas-wrap'));
  graphCanvas.onNodeSelected = () => { statusEl.textContent = 'Node selected'; };
  graphCanvas.onNodeDeselected = () => { statusEl.textContent = 'Ready'; };
  const statusTimer = window.setInterval(() => {
    const state = runtime.getStatus();
    runtimeDetailEl.textContent = `Node: ${state.nodeTitle} · Mode: ${state.mode} · ${state.state}`;
    const banner = overlay.querySelector('.behavior-runtime-status');
    banner.textContent = `GRAPH RUNTIME: ${state.state.toUpperCase()}`;
  }, 250);
  presetSelect.addEventListener('change', () => loadPreset(presetSelect.value));
  refreshPresetSelect();
  persistPresets();
  refresh(); resize();
  return {
    update: runtime.update,
    resetRuntime: runtime.reset,
    setEnabled(value) { runtime.setEnabled(value); overlay.querySelector('.behavior-runtime-status').textContent = value ? 'GRAPH RUNTIME: ACTIVE' : 'GRAPH RUNTIME: DISABLED · MANUAL CONTROLS'; },
    isEnabled: runtime.isEnabled,
    getStatus: runtime.getStatus
  };
}
