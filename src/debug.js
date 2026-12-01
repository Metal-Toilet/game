import './debug.css';

const logs = [];
const MAX_LOGS = 160;
let api = null;
let panel = null;
let activeTab = 'state';
let refreshTimer = null;

function timestamp() {
  return new Date().toLocaleTimeString([], { hour12: false });
}

function pushLog(level, message, detail) {
  logs.push({ time: timestamp(), level, message, detail });
  if (logs.length > MAX_LOGS) logs.shift();
  if (panel && panel.classList.contains('open') && activeTab === 'log') renderLog();
}

window.addEventListener('error', (event) => {
  pushLog('error', event.message, event.error?.stack || event.filename || '');
});

window.addEventListener('unhandledrejection', (event) => {
  pushLog(
    'error',
    `Unhandled rejection: ${event.reason?.message || event.reason}`,
    event.reason?.stack || '',
  );
});

window.addEventListener('atlas:debug', (event) => {
  const { type, ...detail } = event.detail || {};
  pushLog(type === 'error' ? 'error' : 'info', type || 'event', detail);
});

function createPanel() {
  if (panel) return panel;

  const toggle = document.createElement('button');
  toggle.className = 'atlas-debug-toggle';
  toggle.id = 'atlasDebugToggle';
  toggle.textContent = 'DEBUG';
  toggle.title = 'Toggle Atlas debug console (Ctrl+Shift+D)';
  toggle.addEventListener('click', togglePanel);
  document.body.appendChild(toggle);

  panel = document.createElement('section');
  panel.className = 'atlas-debug-panel';
  panel.id = 'atlasDebugPanel';
  panel.innerHTML = `
    <div class="atlas-debug-head">
      <span>ATLAS DEBUG CONSOLE</span>
      <button type="button" data-debug-close aria-label="Close debug console">close ×</button>
    </div>
    <div class="atlas-debug-tabs">
      <button class="atlas-debug-tab active" data-debug-tab="state">State</button>
      <button class="atlas-debug-tab" data-debug-tab="log">Log</button>
      <button class="atlas-debug-tab" data-debug-tab="actions">Actions</button>
    </div>
    <div class="atlas-debug-body"></div>
  `;
  document.body.appendChild(panel);

  panel.querySelector('[data-debug-close]').addEventListener('click', () => togglePanel(false));
  panel.querySelectorAll('[data-debug-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      activeTab = button.dataset.debugTab;
      panel
        .querySelectorAll('[data-debug-tab]')
        .forEach((tab) => tab.classList.toggle('active', tab === button));
      renderPanel();
    });
  });

  return panel;
}

function togglePanel(force) {
  createPanel();
  const shouldOpen = typeof force === 'boolean' ? force : !panel.classList.contains('open');
  panel.classList.toggle('open', shouldOpen);
  document.getElementById('atlasDebugToggle').classList.add('visible');
  if (shouldOpen) {
    renderPanel();
    clearInterval(refreshTimer);
    refreshTimer = setInterval(renderPanel, 600);
  } else {
    clearInterval(refreshTimer);
  }
}

function summaryMarkup() {
  if (!api) return '<pre>Debug API not installed yet.</pre>';
  const state = api.getState();
  const metrics = api.getMetrics();
  const entries = [
    ['Date', `${state.month + 1}/${state.year}`],
    ['Player', state.player],
    ['Selected', state.selected],
    ['Screen', state.screen],
    ['Map mode', state.mode],
    ['Panel', state.panel],
    ['Countries', metrics.countryCount],
    ['Events', state.events.length],
    ['Last tick', `${metrics.lastTickMs.toFixed(1)} ms`],
    ['Viewport', metrics.viewport],
  ];
  return `<div class="atlas-debug-summary">${entries.map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join('')}</div><pre>${JSON.stringify(state.visibleModules, null, 2)}</pre>`;
}

function renderLog() {
  if (!logs.length) return '<pre>No log entries.</pre>';
  return `<div class="atlas-debug-log">${logs
    .slice()
    .reverse()
    .map(
      (entry) => `
    <div class="atlas-debug-entry ${entry.level}">
      <span class="time">${entry.time}</span>${entry.message}
      ${entry.detail ? `<pre>${typeof entry.detail === 'string' ? escapeHtml(entry.detail) : escapeHtml(JSON.stringify(entry.detail, null, 2))}</pre>` : ''}
    </div>`,
    )
    .join('')}</div>`;
}

function actionsMarkup() {
  return `<div class="atlas-debug-actions">
    <button data-debug-action="advance1">Advance 1 month</button>
    <button data-debug-action="advance12">Advance 12 months</button>
    <button data-debug-action="france">Select France</button>
    <button data-debug-action="japan">Select Tokugawa Japan</button>
    <button data-debug-action="production">Open Production</button>
    <button data-debug-action="classes">Class map mode</button>
    <button data-debug-action="formations">Formation map mode</button>
    <button data-debug-action="refresh">Force refresh</button>
    <button data-debug-action="snapshot">Export snapshot</button>
    <button data-debug-action="clear">Clear local save</button>
  </div>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderPanel() {
  if (!panel || !panel.classList.contains('open')) return;
  const body = panel.querySelector('.atlas-debug-body');
  if (activeTab === 'state') body.innerHTML = summaryMarkup();
  if (activeTab === 'log') body.innerHTML = renderLog();
  if (activeTab === 'actions') {
    body.innerHTML = actionsMarkup();
    body.querySelectorAll('[data-debug-action]').forEach((button) => {
      button.addEventListener('click', () => runAction(button.dataset.debugAction));
    });
  }
}

function runAction(action) {
  if (!api) return;
  const actions = {
    advance1: () => api.advanceMonths(1),
    advance12: () => api.advanceMonths(12),
    france: () => api.selectNation('France'),
    japan: () => api.selectNation('Tokugawa Japan'),
    production: () => api.openScreen('production'),
    classes: () => api.setMode('classes'),
    formations: () => api.setMode('formations'),
    refresh: () => api.refresh(),
    snapshot: () => api.exportSnapshot(),
    clear: () => {
      localStorage.removeItem('world-atlas-v2');
      pushLog('warn', 'Local save cleared');
    },
  };
  actions[action]?.();
  renderPanel();
}

export function installDebugTools(options) {
  api = options;
  window.AtlasDebug = {
    getState: () => JSON.parse(JSON.stringify(options.getState())),
    getMetrics: () => options.getMetrics(),
    getLogs: () => logs.slice(),
    log: (message, detail) => pushLog('info', message, detail),
    warn: (message, detail) => pushLog('warn', message, detail),
    error: (message, detail) => pushLog('error', message, detail),
    toggle: () => togglePanel(),
    selectNation: (name) => options.selectNation(name),
    setMode: (mode) => options.setMode(mode),
    setView: (view) => options.setView(view),
    openScreen: (screen) => options.openScreen(screen),
    advanceMonths: (months) => options.advanceMonths(months),
    setDate: (year, month) => options.setDate(year, month),
    refresh: () => options.refresh(),
    exportSnapshot: () => options.exportSnapshot(),
    clearSave: () => localStorage.removeItem('world-atlas-v2'),
  };

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      togglePanel();
    }
  });

  const requested = new URLSearchParams(window.location.search).has('debug');
  if (requested) togglePanel(true);
  else document.getElementById('atlasDebugToggle')?.classList.add('visible');
}
