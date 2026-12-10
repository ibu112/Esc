// =========================================================================
// CONSTANTS, UTILITIES & XSS SAFETY
// =========================================================================
const STORAGE_KEY = 'esc_chennai_heritage_v2';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const IDENTITY_TAGS = ['LGBTQ+ Friendly', 'Queer', 'Straight', 'Gay', 'Lesbian', 'Bisexual', 'Non-Binary', 'Women', 'Men', 'Introvert', 'Extrovert'];

const LEAFLET_CSS_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_CSS_INTEGRITY = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H';
const LEAFLET_JS_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_JS_INTEGRITY = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH';
const LEAFLET_CLUSTER_CSS_URL = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css';
const LEAFLET_CLUSTER_CSS_INTEGRITY = 'sha384-pmjIAcz2bAn0xukfxADbZIb3t8oRT9Sv0rvO+BR5Csr6Dhqq+nZs59P0pPKQJkEV';
const LEAFLET_CLUSTER_DEFAULT_CSS_URL = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css';
const LEAFLET_CLUSTER_DEFAULT_CSS_INTEGRITY = 'sha384-wgw+aLYNQ7dlhK47ZPK7FRACiq7ROZwgFNg0m04avm4CaXS+Z9Y7nMu8yNjBKYC+';
const LEAFLET_CLUSTER_JS_URL = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js';
const LEAFLET_CLUSTER_JS_INTEGRITY = 'sha384-eXVCORTRlv4FUUgS/xmOyr66XBVraen8ATNLMESp92FKXLAMiKkerixTiBvXriZr';

let escApiKey = localStorage.getItem('esc_gemini_key') || '';
let mapInstance = null;
let arenaUpdatesPaused = false;
let mapLayer = null;
let eventMarkersById = {};
let staticMarkers = [];
let staticMapLayerPopulated = false;
let leafletAssetsPromise = null;
let leafletCssLoaded = false;
let leafletAssetsReady = false;
let leafletLoadAttempted = false;
const loadedStylesheetUrls = new Set();
let activeTab = 'pulse';
let pulseSearchTimer = null;
const PULSE_SEARCH_DEBOUNCE_MS = 140;
const dirtyViews = {
  'pulse-list': true,
  'pulse-map': true,
  'arena': true,
  'connect': true,
  'hub-chats': true,
  'hub-perks': true,
  'hub-passport': true
};

function isLeafletReady() {
  return Boolean(window.L && (leafletAssetsReady || !leafletLoadAttempted));
}

function loadLeafletAssets() {
  if (isLeafletReady()) {
    return Promise.resolve(window.L);
  }
  if (leafletAssetsPromise) return leafletAssetsPromise;
  leafletLoadAttempted = true;

  const loadStylesheet = (url, label, integrity) => new Promise((resolve, reject) => {
    if (loadedStylesheetUrls.has(url)) {
      resolve();
      return;
    }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    if (integrity) {
      link.integrity = integrity;
      link.crossOrigin = 'anonymous';
    }
    link.onload = () => {
      loadedStylesheetUrls.add(url);
      if (url === LEAFLET_CSS_URL) leafletCssLoaded = true;
      resolve();
    };
    link.onerror = () => {
      link.remove();
      reject(new Error(`Failed to load ${label}`));
    };
    const appStylesheet = document.head.querySelector('link[href$="styles.css"], style');
    if (appStylesheet) {
      document.head.insertBefore(link, appStylesheet);
    } else {
      document.head.appendChild(link);
    }
  });

  const loadCoreJs = () => new Promise((resolve, reject) => {
    if (window.L) {
      resolve(window.L);
      return;
    }
    const script = document.createElement('script');
    script.src = LEAFLET_JS_URL;
    script.integrity = LEAFLET_JS_INTEGRITY;
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.onload = () => {
      if (window.L) {
        resolve(window.L);
      } else {
        script.remove();
        reject(new Error('Leaflet loaded without window.L'));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Failed to load Leaflet JS'));
    };
    document.head.appendChild(script);
  });

  const loadClusterJs = () => new Promise((resolve) => {
    if (window.L && typeof window.L.markerClusterGroup === 'function') {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = LEAFLET_CLUSTER_JS_URL;
    script.integrity = LEAFLET_CLUSTER_JS_INTEGRITY;
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      resolve();
    };
    document.head.appendChild(script);
  });

  const clusterCssPromise = Promise.all([
    loadStylesheet(LEAFLET_CLUSTER_CSS_URL, 'MarkerCluster CSS', LEAFLET_CLUSTER_CSS_INTEGRITY).catch(() => {}),
    loadStylesheet(LEAFLET_CLUSTER_DEFAULT_CSS_URL, 'MarkerCluster Default CSS', LEAFLET_CLUSTER_DEFAULT_CSS_INTEGRITY).catch(() => {})
  ]);

  leafletAssetsPromise = Promise.all([
    loadStylesheet(LEAFLET_CSS_URL, 'Leaflet CSS', LEAFLET_CSS_INTEGRITY),
    loadCoreJs()
  ])
    .then(() => Promise.all([clusterCssPromise, loadClusterJs()]))
    .then(() => {
      leafletAssetsReady = true;
      return window.L;
    })
    .catch((err) => {
      leafletAssetsPromise = null;
      throw err;
    });

  return leafletAssetsPromise;
}

function markViewsDirty(...views) {
  views.forEach(v => {
    if (Object.prototype.hasOwnProperty.call(dirtyViews, v)) {
      dirtyViews[v] = true;
    }
  });
}

function markAllViewsDirty() {
  Object.keys(dirtyViews).forEach(k => { dirtyViews[k] = true; });
}

function isViewVisible(view) {
  if (view === 'pulse-list') return activeTab === 'pulse' && state.pulseMode === 'list';
  if (view === 'pulse-map') return activeTab === 'pulse' && state.pulseMode === 'map';
  if (view === 'arena') return activeTab === 'arena';
  if (view === 'connect') return activeTab === 'connect';
  if (view === 'hub-chats') return activeTab === 'hub' && state.hubSubTab === 'chats';
  if (view === 'hub-perks') return activeTab === 'hub' && state.hubSubTab === 'perks';
  if (view === 'hub-passport') return activeTab === 'hub' && state.hubSubTab === 'passport';
  return false;
}

function renderViewIfDirty(view) {
  if (!dirtyViews[view] || !isViewVisible(view)) return;
  let viewRoot = null;
  if (view === 'pulse-list') {
    renderEvents(getFilteredEvents());
    dirtyViews['pulse-list'] = false;
    viewRoot = document.getElementById('pulseListContainer');
  } else if (view === 'pulse-map') {
    const filtered = getFilteredEvents();
    renderMapPins(filtered);
    if (isLeafletReady()) {
      initLeafletMap();
      renderLeafletMarkers(filtered);
      dirtyViews['pulse-map'] = false;
    } else {
      const alreadyLoading = Boolean(leafletAssetsPromise);
      const loadPromise = loadLeafletAssets();
      if (!alreadyLoading) {
        loadPromise
          .then(() => {
            if (!isViewVisible('pulse-map')) return;
            initLeafletMap();
            const latestFiltered = getFilteredEvents();
            renderMapPins(latestFiltered);
            renderLeafletMarkers(latestFiltered);
            dirtyViews['pulse-map'] = false;
            enforceA11yDefaults(document.getElementById('pulseMapContainer'));
          })
          .catch(() => {
            if (isViewVisible('pulse-map')) {
              showToast('Could not load interactive map. Tap Map to retry or use the pin list below.', 'crimson');
            }
          });
      }
    }
    viewRoot = document.getElementById('pulseMapContainer');
  } else if (view === 'arena') {
    selectLiveMatch(state.activeLiveIdx);
    updateArenaPauseButton();
    renderArenaLists();
    dirtyViews['arena'] = false;
    viewRoot = document.getElementById('view-arena');
  } else if (view === 'connect') {
    renderConnect();
    dirtyViews['connect'] = false;
    viewRoot = document.getElementById('view-connect');
  } else if (view === 'hub-chats') {
    renderChatThreads();
    renderActiveChat();
    dirtyViews['hub-chats'] = false;
    viewRoot = document.getElementById('hub-chats');
  } else if (view === 'hub-perks') {
    renderPerksAndTickets();
    dirtyViews['hub-perks'] = false;
    viewRoot = document.getElementById('hub-perks');
  } else if (view === 'hub-passport') {
    renderPassport();
    dirtyViews['hub-passport'] = false;
    viewRoot = document.getElementById('hub-passport');
  }
  if (viewRoot) {
    enforceA11yDefaults(viewRoot);
  }
}

function invalidateAndRender(...views) {
  markViewsDirty(...views);
  views.forEach(v => renderViewIfDirty(v));
}

function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// =========================================================================
// REUSABLE A11Y ICON HELPERS & DOM BOOT GUARD
// =========================================================================
function renderIcon(name, className = '') {
  const classes = className ? `material-symbols-outlined ${escapeHTML(className)}` : 'material-symbols-outlined';
  return `<span class="${classes}" aria-hidden="true">${escapeHTML(name)}</span>`;
}

function renderIconButton({ icon, label, action = '', target = '', className = '', iconClass = '' } = {}) {
  const safeLabel = escapeHTML(String(label ?? '').trim());
  if (!safeLabel) {
    console.warn('[a11y] renderIconButton called without a non-empty label for icon:', icon);
  }
  const actionAttr = action ? ` data-action="${escapeHTML(action)}"` : '';
  const targetAttr = target !== '' && target !== null && target !== undefined ? ` data-target="${escapeHTML(target)}"` : '';
  const classAttr = className ? ` class="${escapeHTML(className)}"` : '';
  return `<button type="button"${actionAttr}${targetAttr}${classAttr} aria-label="${safeLabel}" title="${safeLabel}">${renderIcon(icon, iconClass)}</button>`;
}

function enforceA11yDefaults(root = document) {
  const scope = root || document;
  scope.querySelectorAll('.material-symbols-outlined').forEach(el => {
    if (el.getAttribute('aria-hidden') !== 'true') {
      el.setAttribute('aria-hidden', 'true');
    }
  });

  scope.querySelectorAll('svg.pointer-events-none, .pointer-events-none svg').forEach(svg => {
    if (svg.getAttribute('aria-hidden') !== 'true') {
      svg.setAttribute('aria-hidden', 'true');
    }
    if (svg.getAttribute('focusable') !== 'false') {
      svg.setAttribute('focusable', 'false');
    }
  });

  scope.querySelectorAll('button').forEach(btn => {
    const hasAriaLabel = Boolean((btn.getAttribute('aria-label') || '').trim());
    const hasAriaLabelledBy = Boolean((btn.getAttribute('aria-labelledby') || '').trim());
    if (hasAriaLabel || hasAriaLabelledBy) return;

    const hasIcon = Boolean(btn.querySelector('.material-symbols-outlined, svg'));
    if (!hasIcon) return;

    const clone = btn.cloneNode(true);
    clone.querySelectorAll('[aria-hidden="true"]').forEach(node => node.remove());
    const visibleText = (clone.textContent || '').trim();
    if (!visibleText) {
      console.warn('[a11y] Icon-only <button> is missing an accessible name (aria-label):', btn);
    }
  });
}

// =========================================================================
// SHARED ARIA STATE & LIVE REGION HELPERS
// =========================================================================
function setPressedState(el, pressed) {
  if (!el) return;
  el.setAttribute('aria-pressed', pressed ? 'true' : 'false');
}

function setCurrentNav(el, isCurrent) {
  if (!el) return;
  if (isCurrent) {
    el.setAttribute('aria-current', 'page');
  } else {
    el.removeAttribute('aria-current');
  }
}

function announceStatus(target, message, { isAlert = false, html = null, onRender = null } = {}) {
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  if (!el) return;
  const wasHidden = el.classList.contains('hidden');
  const token = String((Number(el.dataset.announceToken) || 0) + 1);
  el.dataset.announceToken = token;
  el.setAttribute('role', isAlert ? 'alert' : 'status');
  el.setAttribute('aria-live', isAlert ? 'assertive' : 'polite');
  if (wasHidden) {
    el.classList.remove('hidden');
  }
  el.textContent = '';

  const applyContent = () => {
    if (el.dataset.announceToken !== token) return;
    if (html !== null) {
      el.innerHTML = html;
    } else {
      el.textContent = message;
    }
    if (typeof onRender === 'function') onRender(el);
  };

  if (wasHidden) {
    requestAnimationFrame(() => requestAnimationFrame(applyContent));
  } else {
    requestAnimationFrame(applyContent);
  }
}

function showToast(message, tone = 'sage') {
  const container = document.getElementById('toastContainer');
  const dotColors = { sage: 'bg-sage', ochre: 'bg-ochre', plum: 'bg-plum', crimson: 'bg-crimson' };
  const el = document.createElement('div');
  el.className = 'pointer-events-auto px-4 py-3 rounded-xl bg-espresso text-ivory text-xs font-semibold shadow-2xl flex items-center gap-2 transition-all border border-ochre/30';
  if (tone === 'crimson') {
    el.setAttribute('role', 'alert');
  }
  el.innerHTML = `<span class="w-2 h-2 rounded-full ${dotColors[tone] || dotColors.sage}"></span><span>${escapeHTML(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 250);
  }, 3000);
}

const modalTriggers = new WeakMap();
const initializedModals = new WeakSet();
const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isVisibleFocusable(el) {
  return Boolean(el && el.isConnected && typeof el.focus === 'function' && el.getClientRects().length > 0);
}

function restoreModalFocus(dialog) {
  const trigger = modalTriggers.get(dialog);
  modalTriggers.delete(dialog);
  if (isVisibleFocusable(trigger)) {
    trigger.focus();
    return;
  }
  const fallback = Array.from(document.querySelectorAll('#desktopNav .nav-btn, nav .mob-nav, main button')).find(isVisibleFocusable);
  if (fallback) fallback.focus();
}

function initDialogElement(dialog) {
  if (!dialog || initializedModals.has(dialog)) return;
  initializedModals.add(dialog);

  dialog.addEventListener('close', () => {
    dialog.classList.add('hidden');
    dialog.classList.remove('flex');
    restoreModalFocus(dialog);
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      closeModal(dialog.id);
    }
  });
}

function initModalDialogs() {
  document.querySelectorAll('dialog.esc-modal').forEach(initDialogElement);
}

function openModal(id) {
  const dialog = document.getElementById(id);
  if (!dialog) return;
  initDialogElement(dialog);
  if (dialog.open) return;

  if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
    modalTriggers.set(dialog, document.activeElement);
  } else {
    modalTriggers.delete(dialog);
  }

  dialog.classList.remove('hidden');
  dialog.classList.add('flex');
  dialog.showModal();

  const firstFocusable = dialog.querySelector(FOCUSABLE_SELECTOR);
  if (firstFocusable && typeof firstFocusable.focus === 'function') {
    firstFocusable.focus();
  }
}

function closeModal(id) {
  const dialog = document.getElementById(id);
  if (!dialog) return;
  dialog.classList.add('hidden');
  dialog.classList.remove('flex');
  if (dialog.open) {
    dialog.close();
  }
}

// =========================================================================
// OPTIONAL GEMINI 3.5 FLASH-LITE CLIENT
// =========================================================================
async function callGeminiOptional(prompt, maxTokens = 260) {
  if (!escApiKey) return null;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': escApiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: maxTokens, thinkingConfig: { thinkingLevel: 'minimal' } }
        })
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    return parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim() || null;
  } catch {
    return null;
  }
}

async function testEscGeminiKey() {
  const val = document.getElementById('escGeminiKey').value.trim();
  const st = document.getElementById('escKeyStatus');
  const btn = document.getElementById('escTestKeyBtn');
  const setStatusTone = (toneClass) => {
    st.classList.remove('text-sage', 'text-crimson');
    st.classList.add(toneClass);
  };
  if (!val) {
    setStatusTone('text-crimson');
    announceStatus(st, '✗ Paste a Google AI Studio key first.', { isAlert: true });
    return;
  }
  btn.disabled = true; btn.textContent = 'Testing...';
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': val },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply: OK' }] }],
          generationConfig: { maxOutputTokens: 16, thinkingConfig: { thinkingLevel: 'minimal' } }
        })
      }
    );
    if (res.ok) {
      setStatusTone('text-sage');
      announceStatus(st, `✓ Connected cleanly to ${GEMINI_MODEL}!`, { isAlert: false });
    } else {
      const e = await res.json().catch(() => ({}));
      setStatusTone('text-crimson');
      announceStatus(st, `✗ HTTP ${res.status}: ${e.error?.message || 'Key rejected'}`, { isAlert: true });
    }
  } catch {
    setStatusTone('text-crimson');
    announceStatus(st, '✗ Network error reaching Gemini API.', { isAlert: true });
  } finally {
    btn.disabled = false; btn.textContent = 'Test Key';
  }
}

function saveEscGeminiKey() {
  escApiKey = document.getElementById('escGeminiKey').value.trim();
  localStorage.setItem('esc_gemini_key', escApiKey);
  updateAiPill();
  showToast(escApiKey ? `Live ${GEMINI_MODEL} enabled!` : 'Switched to Instant Engine', 'sage');
}

function clearEscGeminiKey() {
  escApiKey = '';
  localStorage.removeItem('esc_gemini_key');
  document.getElementById('escGeminiKey').value = '';
  const st = document.getElementById('escKeyStatus');
  st.classList.add('hidden');
  st.textContent = '';
  st.setAttribute('role', 'status');
  st.setAttribute('aria-live', 'polite');
  updateAiPill();
  showToast('Using offline Instant Engine', 'ochre');
}

function updateAiPill() {
  const pill = document.getElementById('aiModePill');
  if (!pill) return;
  pill.textContent = escApiKey ? 'GEMINI 3.5 LIVE' : 'INSTANT ENGINE';
  pill.className = escApiKey
    ? 'text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-ochreSoft text-espresso'
    : 'text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-sageSoft text-sage';
}

// =========================================================================
// SEED DATA (CHENNAI HYPERLOCAL — NOV/DEC 2026)
// =========================================================================
const DEFAULT_STATE = {
  user: {
    name: 'Aarav',
    area: 'Adyar · IIT Madras',
    gender: 'Man',
    orientation: 'All',
    identity: ['LGBTQ+ Friendly', 'Extrovert'],
    isPro: false,
    checkins: 14
  },
  pulseFilter: 'All',
  pulseMode: 'list',
  connectMode: 'friends',
  connectIdentityFilter: 'All',
  hubSubTab: 'chats',
  activeChatId: 'chat-maya',
  activeLiveIdx: 0,
  events: [
    { id: 'ev-1', title: '5v5 Floodlit Turf Football', category: 'Sports', area: 'T. Nagar', time: 'Tonight, 7:30 PM', joined: 7, max: 10, fee: 150, tag: 'Beginners Welcome', host: 'Karthik', lat: 13.0418, lng: 80.2341, userJoined: false },
    { id: 'ev-2', title: 'Golden Hour Skate & Longboard Jam', category: 'Sports', area: 'Besant Nagar', time: 'Tomorrow, 5:15 PM', joined: 11, max: 16, fee: 0, tag: 'Bring Your Gear', host: 'Sanjay', lat: 13.0002, lng: 80.2707, userJoined: false },
    { id: 'ev-3', title: 'Queer Book & Filter Coffee Circle', category: 'LGBTQ+ Safe', area: 'Gopalapuram (Amethyst)', time: 'Sat, 4:30 PM', joined: 8, max: 12, fee: 0, tag: 'LGBTQ+ Safe Space', host: 'Meera & Dev', lat: 13.0520, lng: 80.2540, userJoined: false },
    { id: 'ev-4', title: 'Madras Rapid Chess & Chai Night', category: 'Hobbies', area: 'Mylapore', time: 'Fri, 6:30 PM', joined: 14, max: 16, fee: 80, tag: 'All ELO Levels', host: 'Rohan', lat: 13.0337, lng: 80.2778, userJoined: false },
    { id: 'ev-5', title: 'Women-Only Sunrise 5K & Dosa Run', category: 'Women-Only', area: 'Elliot’s Beach', time: 'Sun, 6:00 AM', joined: 19, max: 25, fee: 0, tag: 'Women-Only Safe Space', host: 'Ananya', lat: 12.9988, lng: 80.2716, userJoined: false },
    { id: 'ev-6', title: 'Indie Synth, Guitar & Open Mic Jam', category: 'Hobbies', area: 'Anna Nagar', time: 'Sat, 7:00 PM', joined: 6, max: 10, fee: 100, tag: 'LGBTQ+ Friendly', host: 'Arjun', lat: 13.0850, lng: 80.2101, userJoined: false }
  ],
  tournaments: [
    { id: 't-1', name: 'Chennai Street 5v5 Turf Cup', sport: 'Football', venue: 'Velocity Turf, Velachery', date: 'Nov 29', fee: 800, prize: '₹25,000 + Scout Trial', slotsLeft: 3, maxSlots: 16, lat: 12.9941, lng: 80.2190, registered: false },
    { id: 't-2', name: 'Marina Skate Open — Best Trick', sport: 'Skateboarding', venue: 'Besant Nagar Promenade', date: 'Dec 6', fee: 200, prize: '₹12,000 + Pro Deck', slotsLeft: 9, maxSlots: 32, lat: 13.0005, lng: 80.2725, registered: false },
    { id: 't-3', name: 'Madras Blitz Chess Championship', sport: 'Chess', venue: 'Writer’s Café, Gopalapuram', date: 'Dec 13', fee: 150, prize: '₹10,000 + FIDE Mentorship', slotsLeft: 5, maxSlots: 40, lat: 13.0504, lng: 80.2561, registered: false }
  ],
  teams: [
    { rank: 1, name: 'IITM Streetballers', area: 'Adyar', sport: 'Football', w: 9, l: 1, pts: 27 },
    { rank: 2, name: 'Loyola Lions', area: 'Nungambakkam', sport: 'Football', w: 8, l: 2, pts: 24 },
    { rank: 3, name: 'Besant Boarders', area: 'Besant Nagar', sport: 'Skate', w: 7, l: 1, pts: 22 },
    { rank: 4, name: 'Mylapore Gambits', area: 'Mylapore', sport: 'Chess', w: 11, l: 3, pts: 21 },
    { rank: 5, name: 'Anna Nagar Phantoms', area: 'Anna Nagar', sport: 'Football', w: 6, l: 3, pts: 18 }
  ],
  talents: [
    { id: 'tal-1', name: 'Karthik V.', team: 'IITM Streetballers', stat: '14 Goals · 6 Assists', badge: 'Scout Watchlist', sport: 'Football' },
    { id: 'tal-2', name: 'Nivedita R.', team: 'Mylapore Gambits', stat: '1980 Blitz ELO', badge: 'Undefeated Streak', sport: 'Chess' },
    { id: 'tal-3', name: 'Zain S.', team: 'Besant Boarders', stat: '9.4 Avg Trick Score', badge: 'Street MVP', sport: 'Skate' }
  ],
  people: [
    { id: 'p-maya', mode: 'friends', gender: 'Woman', interestedIn: ['Woman', 'Non-Binary'], name: 'Maya', area: 'Adyar · IITM', reliability: 99, tags: ['Queer', 'LGBTQ+ Friendly', 'Women', 'Introvert'], interests: ['Photography', 'Filter Coffee', 'Skate'], planIdea: 'Golden hour street photo walk at Mylapore + Writer’s Café', bio: 'Film photography & slow weekends. Looking for creative walk buddies.' },
    { id: 'p-arjun', mode: 'friends', gender: 'Man', interestedIn: ['Woman'], name: 'Arjun', area: 'Guindy · Anna Univ', reliability: 96, tags: ['Straight', 'LGBTQ+ Friendly', 'Men', 'Extrovert'], interests: ['Football', 'Guitar', 'Street Food'], planIdea: '7 PM turf match at T. Nagar followed by Midnight Kothu Parotta', bio: 'Always down for a last-minute turf slot or acoustic jam.' },
    { id: 'p-dev', mode: 'spark', gender: 'Man', interestedIn: ['Man', 'Non-Binary'], name: 'Dev', area: 'Nungambakkam', reliability: 97, tags: ['Gay', 'Queer', 'LGBTQ+ Friendly', 'Men', 'Extrovert'], interests: ['Indie Cinema', 'Chess', 'Specialty Coffee'], planIdea: 'Amethyst courtyard coffee + rapid chess game + vintage bookstore', bio: 'Design nerd, enthusiastic at chess. Real conversations only.' },
    { id: 'p-riya', mode: 'spark', gender: 'Woman', interestedIn: ['Woman', 'Non-Binary'], name: 'Riya', area: 'Besant Nagar', reliability: 100, tags: ['Lesbian', 'Queer', 'LGBTQ+ Friendly', 'Women', 'Introvert'], interests: ['Surfing', 'Books', 'Art Galleries'], planIdea: 'Morning surf watch at Kovalam + iced latte + indie gallery hop', bio: 'Quiet beaches, loud playlists, and zero mindless swiping.' },
    { id: 'p-sam', mode: 'spark', gender: 'Non-Binary', interestedIn: ['Man', 'Woman', 'Non-Binary'], name: 'Sam', area: 'Anna Nagar', reliability: 95, tags: ['Non-Binary', 'Bisexual', 'Queer', 'LGBTQ+ Friendly', 'Introvert'], interests: ['Board Games', 'Anime', 'Ramen'], planIdea: 'Catan night + ramen crawl in Nungambakkam', bio: 'Will beat you at Catan and then buy you dessert.' },
    { id: 'p-ananya', mode: 'spark', gender: 'Woman', interestedIn: ['Man', 'Woman'], name: 'Ananya', area: 'Teynampet · Stella', reliability: 98, tags: ['Straight', 'LGBTQ+ Friendly', 'Women', 'Extrovert'], interests: ['Running', 'Dance', 'Open Mic'], planIdea: 'Sunset beach walk + open mic night + artisanal gelato', bio: 'High energy, zero flakiness. Let’s actually meet IRL.' },
    { id: 'c-skate', mode: 'crews', gender: 'Group', interestedIn: ['Man', 'Woman', 'Non-Binary'], name: 'Besant Boarders Crew', area: 'Besant Nagar · 6 members', reliability: 97, tags: ['LGBTQ+ Friendly', 'Extrovert'], interests: ['Skateboarding', 'Filming', 'Streetwear'], planIdea: 'Saturday sunset skate session + rooftop chai debrief', bio: 'Open crew for skaters & videographers of all skill levels.' },
    { id: 'c-chess', mode: 'crews', gender: 'Group', interestedIn: ['Man', 'Woman', 'Non-Binary'], name: 'Madras Chess Collective', area: 'Mylapore · 12 members', reliability: 99, tags: ['LGBTQ+ Friendly', 'Introvert', 'Queer'], interests: ['Chess', 'Filter Coffee', 'Strategy'], planIdea: 'Friday 5+0 Blitz bracket at Writer’s Café', bio: 'Casual boards, serious banter. Beginners very welcome.' }
  ],
  perks: [
    { id: 'perk-brew', brand: 'The Brew Room', area: 'Nungambakkam', deal: '25% OFF Group Filter Coffee', left: 14, sponsor: true, lat: 13.0569, lng: 80.2450 },
    { id: 'perk-decathlon', brand: 'Decathlon OMR', area: 'Perungudi', deal: '₹300 OFF Turf Boots & Gear', left: 22, sponsor: true, lat: 12.9654, lng: 80.2461 },
    { id: 'perk-writers', brand: 'Writer’s Café', area: 'Gopalapuram', deal: 'FREE Espresso on Check-In', left: 9, sponsor: false, lat: 13.0504, lng: 80.2561 },
    { id: 'perk-velocity', brand: 'Velocity Sports Turf', area: 'Velachery', deal: '₹400 OFF 1-Hr Night Booking', left: 6, sponsor: true, lat: 12.9941, lng: 80.2190 }
  ],
  claimedPerks: {},
  tickets: [],
  chats: {
    'chat-maya': {
      id: 'chat-maya',
      name: 'Maya',
      sub: 'Friends · Adyar',
      pinnedPlan: 'Mylapore Photo Walk → Writer’s Café',
      lat: 13.0337, lng: 80.2778,
      messages: [
        { from: 'them', text: 'Hey! Saw you’re around Adyar too. Still up for the Mylapore golden hour walk this Saturday?', time: '2:14 PM' }
      ]
    },
    'chat-crew': {
      id: 'chat-crew',
      name: 'Madras Chess Collective',
      sub: 'Crew Chat · 12 members',
      pinnedPlan: 'Friday Blitz Bracket · 6:30 PM',
      lat: 13.0504, lng: 80.2561,
      messages: [
        { from: 'them', sender: 'Rohan', text: 'Boards are reserved near the courtyard! Who is bringing the extra clock?', time: '1:40 PM' }
      ]
    }
  }
};

const LIVE_MATCHES = [
  {
    tournament: 'Chennai Turf Cup · Final',
    venue: 'T. Nagar Arena Turf',
    home: { name: 'IITM Streetballers', badge: 'IS', area: 'Adyar', score: 3 },
    away: { name: 'Loyola Lions', badge: 'LL', area: 'Nungambakkam', score: 2 },
    viewers: 248, cheers: 84, minutes: 38, seconds: 14,
    sponsor: 'Broadcast powered by Decathlon OMR — Flat ₹300 off turf boots for viewers',
    commentary: [
      "⚡ 38' — Karthik (IITM) nutmegs defender on the right wing, crowd goes wild!",
      "🔥 39' — Huge diving save by Loyola’s keeper off a top-corner volley!",
      "📢 Scout Alert: Chennai youth academy scout spotted watching from the sideline.",
      "⚡ 40' — Fast counter-attack by Loyola Lions — corner kick awarded!"
    ],
    chat: [
      { user: 'priya_k', text: 'Karthik is unreal today 🔥' },
      { user: 'vikram_99', text: 'Loyola defense needs to wake up!!' },
      { user: 'chennai_scout', text: 'Tracking #7 from IITM, serious pace.' }
    ]
  },
  {
    tournament: 'Madras Rapid Chess · Semifinal',
    venue: 'Writer’s Café Courtyard',
    home: { name: 'Mylapore Gambits', badge: 'MG', area: 'Mylapore', score: 2 },
    away: { name: 'Adyar Knights', badge: 'AK', area: 'Adyar', score: 2 },
    viewers: 134, cheers: 51, minutes: 11, seconds: 42,
    sponsor: 'Stream sponsored by Writer’s Café — Free Espresso for live viewers checking in today',
    commentary: [
      "♟️ Move 28 — Nivedita sacrifices the rook on f7! Brilliant tactical shot!",
      "⏱️ Time scramble! Both players under 90 seconds on the clock.",
      "🔥 Crowd packed three rows deep at Writer’s Café watching Board 1!"
    ],
    chat: [
      { user: 'blitz_sam', text: 'Rxf7!! No way she saw that in 10 seconds 🤯' },
      { user: 'rohan_m', text: 'Nivedita is easily 2100 strength' }
    ]
  }
];

const CONCIERGE_RECOMMENDATIONS = {
  football: {
    text: '⚽ Best drop tonight: 5v5 Floodlit Turf Football at T. Nagar (7:30 PM, ₹150) — 3 spots left!',
    action: () => { cancelPulseSearchDebounce(); state.pulseFilter = 'Sports'; saveState(); renderPulseFilters(); markViewsDirty('pulse-list', 'pulse-map'); switchTab('pulse'); }
  },
  queer: {
    text: '🏳️‍🌈 Safe pick: Queer Book & Filter Coffee Circle at Amethyst (Free) + verified Queer profiles in Connect.',
    action: () => { cancelPulseSearchDebounce(); state.pulseFilter = 'LGBTQ+ Safe'; saveState(); renderPulseFilters(); markViewsDirty('pulse-list', 'pulse-map'); switchTab('pulse'); }
  },
  coffee: {
    text: '☕ Chill plan: Claim 25% off at The Brew Room & join Madras Rapid Chess at Mylapore.',
    action: () => { switchTab('hub', 'perks'); }
  }
};

let state = loadState();
let selectedTournamentId = null;
let commentaryIndex = 0;

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch { /* ignore */ }
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

function resetDemoState() {
  cancelPulseSearchDebounce();
  const searchEl = document.getElementById('pulseSearch');
  if (searchEl) searchEl.value = '';
  localStorage.removeItem(STORAGE_KEY);
  state = JSON.parse(JSON.stringify(DEFAULT_STATE));
  saveState();
  staticMapLayerPopulated = false;
  staticMarkers = [];
  eventMarkersById = {};
  if (mapLayer) mapLayer.clearLayers();
  renderAll();
  showToast('Demo state reset cleanly!', 'sage');
}

// =========================================================================
// NAVIGATION
// =========================================================================
function switchTab(tab, subTab = null) {
  activeTab = tab;
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  const target = document.getElementById(`view-${tab}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    const active = btn.dataset.nav === tab;
    btn.className = `nav-btn w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
      active ? 'bg-ochreSoft/85 text-espresso warm-border border-ochre/40 shadow-sm' : 'text-umber hover:text-espresso hover:bg-ivory/70'
    }`;
    setCurrentNav(btn, active);
  });
  document.querySelectorAll('.mob-nav').forEach(btn => {
    const active = btn.dataset.nav === tab;
    btn.className = `mob-nav flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-semibold relative ${
      active ? 'text-ochreText font-bold' : 'text-umber'
    }`;
    setCurrentNav(btn, active);
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (tab === 'pulse') {
    syncPulseModeUI();
    if (state.pulseMode === 'map') {
      renderViewIfDirty('pulse-map');
      if (mapInstance) {
        setTimeout(() => mapInstance.invalidateSize(), 100);
      }
    } else {
      renderViewIfDirty('pulse-list');
    }
  } else if (tab === 'arena') {
    renderViewIfDirty('arena');
  } else if (tab === 'connect') {
    renderViewIfDirty('connect');
  } else if (tab === 'hub') {
    setHubSubTab(subTab || state.hubSubTab || 'chats');
  }
  syncLiveTickerLifecycle();
}

// =========================================================================
// TAB 1: PULSE (DROPS + INTERACTIVE LEAFLET VOYAGER MAP)
// =========================================================================
function cancelPulseSearchDebounce() {
  if (pulseSearchTimer !== null) {
    clearTimeout(pulseSearchTimer);
    pulseSearchTimer = null;
    return true;
  }
  return false;
}

function onPulseSearchInput() {
  cancelPulseSearchDebounce();
  pulseSearchTimer = setTimeout(() => {
    pulseSearchTimer = null;
    invalidateAndRender('pulse-list', 'pulse-map');
  }, PULSE_SEARCH_DEBOUNCE_MS);
}

function syncPulseModeUI() {
  const isList = state.pulseMode !== 'map';
  const listBtn = document.getElementById('btn-pulse-list');
  const mapBtn = document.getElementById('btn-pulse-map');
  document.getElementById('pulseListContainer').classList.toggle('hidden', !isList);
  document.getElementById('pulseMapContainer').classList.toggle('hidden', isList);
  listBtn.className = `px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${isList ? 'bg-espresso text-ivory' : 'text-umber hover:text-espresso'}`;
  mapBtn.className = `px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${!isList ? 'bg-espresso text-ivory' : 'text-umber hover:text-espresso'}`;
  setPressedState(listBtn, isList);
  setPressedState(mapBtn, !isList);
}

function renderPulseFilters() {
  const cats = ['All', 'Sports', 'Hobbies', 'LGBTQ+ Safe', 'Women-Only', 'Free'];
  const container = document.getElementById('pulseFilters');
  container.innerHTML = cats.map(c => {
    const active = state.pulseFilter === c;
    return `<button data-action="set-pulse-filter" data-target="${escapeHTML(c)}" data-pulse-filter="${escapeHTML(c)}" class="px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
      active ? 'bg-ochre text-espresso font-bold shadow-sm' : 'bg-ivory warm-border text-umber hover:text-espresso hover:border-ochre'
    }">${escapeHTML(c)}</button>`;
  }).join('');
  container.querySelectorAll('button[data-pulse-filter]').forEach(btn => {
    setPressedState(btn, btn.dataset.pulseFilter === state.pulseFilter);
  });
}

function setPulseFilter(cat) {
  cancelPulseSearchDebounce();
  state.pulseFilter = cat;
  saveState();
  renderPulseFilters();
  invalidateAndRender('pulse-list', 'pulse-map');
}

function setPulseMode(mode) {
  const hadPendingSearch = cancelPulseSearchDebounce();
  if (hadPendingSearch) {
    markViewsDirty('pulse-list', 'pulse-map');
  }
  state.pulseMode = mode;
  syncPulseModeUI();
  if (activeTab === 'pulse') {
    if (mode === 'map') {
      renderViewIfDirty('pulse-map');
      if (mapInstance) {
        setTimeout(() => mapInstance.invalidateSize(), 80);
      }
    } else {
      renderViewIfDirty('pulse-list');
    }
  }
}

function initLeafletMap() {
  if (!window.L) return;
  if (!mapInstance) {
    mapInstance = L.map('chennai-leaflet-map', { zoomControl: true }).setView([13.045, 80.248], 12);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &amp; CARTO',
      maxZoom: 18
    }).addTo(mapInstance);
    if (typeof L.markerClusterGroup === 'function') {
      mapLayer = L.markerClusterGroup({
        maxClusterRadius: 40,
        spiderfyOnMaxZoom: true,
        spiderfyDistanceMultiplier: 1.4,
        showCoverageOnHover: false,
        iconCreateFunction: cluster => {
          const count = cluster.getChildCount();
          const label = `${count} map pins in this area`;
          cluster.options.title = label;
          const icon = L.divIcon({
            className: '',
            html: `<div class="esc-cluster"><span aria-hidden="true">${count}</span></div>`,
            iconSize: [36, 36]
          });
          const baseCreateIcon = icon.createIcon.bind(icon);
          icon.createIcon = oldIcon => {
            const el = baseCreateIcon(oldIcon);
            el.setAttribute('aria-label', label);
            el.setAttribute('title', label);
            return el;
          };
          return icon;
        }
      }).addTo(mapInstance);
    } else {
      mapLayer = L.layerGroup().addTo(mapInstance);
    }
  }
  if (!staticMapLayerPopulated) {
    renderStaticMapMarkers();
  }
  setTimeout(() => mapInstance.invalidateSize(), 80);
}

function addMarkersToMapLayer(markers) {
  if (!mapLayer || !markers.length) return;
  if (typeof mapLayer.addLayers === 'function') {
    mapLayer.addLayers(markers);
  } else {
    markers.forEach(m => m.addTo(mapLayer));
  }
}

function removeMarkersFromMapLayer(markers) {
  if (!mapLayer || !markers.length) return;
  if (typeof mapLayer.removeLayers === 'function') {
    mapLayer.removeLayers(markers);
  } else {
    markers.forEach(m => mapLayer.removeLayer(m));
  }
}

function createAccessiblePinMarker({ lat, lng, bg, emoji, label, popupHtml }) {
  const icon = L.divIcon({
    className: '',
    html: `<div class="esc-pin" style="background:${bg}"><span aria-hidden="true">${emoji}</span></div>`,
    iconSize: [34, 34]
  });
  const baseCreateIcon = icon.createIcon.bind(icon);
  icon.createIcon = oldIcon => {
    const el = baseCreateIcon(oldIcon);
    el.setAttribute('aria-label', label);
    return el;
  };
  return L.marker([lat, lng], {
    icon,
    title: label,
    alt: label
  }).bindPopup(popupHtml);
}

function renderStaticMapMarkers() {
  if (!mapLayer || !window.L) return;
  removeMarkersFromMapLayer(staticMarkers);
  staticMarkers = [];

  state.tournaments.forEach(t => {
    staticMarkers.push(createAccessiblePinMarker({
      lat: t.lat,
      lng: t.lng,
      bg: '#D63B47',
      emoji: '🏆',
      label: `${t.name}, ${t.venue}`,
      popupHtml: `<b>🏆 ${escapeHTML(t.name)}</b><br/><span style="color:#6B5E50;font-size:11px">Prize: ${escapeHTML(t.prize)}</span><br/>
       <button data-action="switch-tab" data-target="arena" style="margin-top:6px;background:#261E16;color:#FFFDF8;font-weight:700;padding:4px 10px;border-radius:8px;font-size:11px">Open Arena →</button>`
    }));
  });

  state.perks.forEach(p => {
    staticMarkers.push(createAccessiblePinMarker({
      lat: p.lat,
      lng: p.lng,
      bg: '#C58A21',
      emoji: '🎁',
      label: `${p.brand} perk, ${p.area}`,
      popupHtml: `<b>${escapeHTML(p.brand)}</b><br/><span style="color:#C58A21;font-weight:700;font-size:11px">${escapeHTML(p.deal)}</span><br/>
       <button data-action="claim-perk" data-target="${escapeHTML(p.id)}" style="margin-top:6px;background:#DFA436;color:#261E16;font-weight:700;padding:4px 10px;border-radius:8px;font-size:11px">Claim Perk</button>`
    }));
  });

  addMarkersToMapLayer(staticMarkers);
  staticMapLayerPopulated = true;
}

function renderLeafletMarkers(filteredEvents) {
  if (activeTab !== 'pulse' || state.pulseMode !== 'map' || !mapLayer || !window.L) return;
  if (!staticMapLayerPopulated) {
    renderStaticMapMarkers();
  }
  const list = Array.isArray(filteredEvents) ? filteredEvents : getFilteredEvents();
  removeMarkersFromMapLayer(Object.values(eventMarkersById));
  eventMarkersById = {};

  const nextEventMarkers = [];
  list.forEach(ev => {
    const bg = ev.category === 'LGBTQ+ Safe' ? '#7348C9' : ev.category === 'Sports' ? '#2B7A4B' : '#DFA436';
    const emoji = ev.category === 'LGBTQ+ Safe' ? '🏳️‍🌈' : ev.category === 'Sports' ? '⚽' : '♟️';
    const marker = createAccessiblePinMarker({
      lat: ev.lat,
      lng: ev.lng,
      bg,
      emoji,
      label: `${ev.title}, ${ev.area}`,
      popupHtml: `<div style="min-width:170px">
        <b style="font-size:13px">${escapeHTML(ev.title)}</b><br/>
        <span style="color:#6B5E50;font-size:11px">${escapeHTML(ev.area)} · ${escapeHTML(ev.time)}</span><br/>
        <button data-action="toggle-join-event" data-target="${escapeHTML(ev.id)}" style="margin-top:7px;background:#DFA436;color:#261E16;font-weight:700;padding:4px 10px;border-radius:8px;font-size:11px">${ev.userJoined ? '✓ Joined' : 'Join Drop'}</button>
      </div>`
    });
    eventMarkersById[ev.id] = marker;
    nextEventMarkers.push(marker);
  });

  addMarkersToMapLayer(nextEventMarkers);
}

function getFilteredEvents() {
  const q = (document.getElementById('pulseSearch')?.value || '').trim().toLowerCase();
  return state.events.filter(ev => {
    const matchCat = state.pulseFilter === 'All' || (state.pulseFilter === 'Free' ? ev.fee === 0 : ev.category === state.pulseFilter);
    const matchQuery = !q || (ev.title + ' ' + ev.area + ' ' + ev.category + ' ' + ev.tag).toLowerCase().includes(q) || (q === 'free' && ev.fee === 0);
    return matchCat && matchQuery;
  });
}

function renderEvents(filteredEvents) {
  const list = Array.isArray(filteredEvents) ? filteredEvents : getFilteredEvents();
  updateBadges();

  const container = document.getElementById('pulseListContainer');
  if (!list.length) {
    container.innerHTML = `<div class="col-span-full p-8 rounded-2xl paper-card text-center space-y-2">
      <p class="font-serif font-bold text-lg text-espresso">No Chennai drops match that filter yet</p>
      <p class="text-xs text-umber">Host one in 10 seconds and invite players nearby.</p>
      <button data-action="open-modal" data-target="modal-host" class="mt-2 px-4 py-2 rounded-xl bg-ochre text-espresso font-bold text-xs">Host a Drop</button>
    </div>`;
    return;
  }

  container.innerHTML = list.map(ev => {
    const spotsLeft = Math.max(0, ev.max - ev.joined);
    const catBadge = ev.category === 'LGBTQ+ Safe'
      ? 'bg-plumSoft text-plum'
      : ev.category === 'Women-Only'
        ? 'bg-rose-100 text-rose-700'
        : ev.category === 'Sports'
          ? 'bg-sageSoft text-sage'
          : 'bg-ochreSoft/80 text-espresso';

    return `
      <article class="p-5 rounded-2xl paper-card hover:border-ochre/70 transition flex flex-col justify-between gap-4">
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-md font-bold ${catBadge}">${escapeHTML(ev.category)}</span>
            <span class="text-xs font-mono font-bold ${ev.fee === 0 ? 'text-sage' : 'text-espresso'}">${ev.fee === 0 ? 'FREE' : '₹' + ev.fee}</span>
          </div>
          <div>
            <h3 class="font-serif font-bold text-lg text-espresso leading-snug">${escapeHTML(ev.title)}</h3>
            <p class="text-xs text-umber mt-1 flex items-center gap-1">
              ${renderIcon('location_on', 'text-[15px]')}${escapeHTML(ev.area)} · ${escapeHTML(ev.time)}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-[11px] pt-0.5">
            <span class="px-2.5 py-0.5 rounded-md bg-sand/90 warm-border text-espresso font-medium">${escapeHTML(ev.tag)}</span>
            <span class="text-umber">Host: ${escapeHTML(ev.host)}</span>
          </div>
        </div>

        <div class="pt-3 warm-border-t flex items-center justify-between gap-3">
          <div class="text-xs font-mono">
            <span class="text-espresso font-bold">${ev.joined}/${ev.max}</span>
            <span class="text-umber"> · ${spotsLeft > 0 ? spotsLeft + ' left' : 'Full'}</span>
          </div>
          <button data-action="toggle-join-event" data-target="${escapeHTML(ev.id)}" class="px-4 py-2 rounded-xl text-xs font-bold transition shadow-sm ${
            ev.userJoined
              ? 'bg-sageSoft text-sage border border-sage/35'
              : 'bg-ochre hover:bg-ochreDark text-espresso'
          }">
            ${ev.userJoined ? '✓ Joined' : 'Join Drop'}
          </button>
        </div>
      </article>
    `;
  }).join('');
}

function renderMapPins(filteredEvents) {
  if (activeTab !== 'pulse' || state.pulseMode !== 'map') return;
  const list = Array.isArray(filteredEvents) ? filteredEvents : getFilteredEvents();
  const container = document.getElementById('mapPinList');
  if (container) {
    container.innerHTML = list.map(ev => `
      <div class="p-3.5 rounded-xl paper-card hover:border-ochre transition flex items-center justify-between gap-3">
        <button type="button" data-action="focus-map-pin" data-target="${escapeHTML(ev.id)}" class="interactive-card min-w-0 flex-1 rounded-lg cursor-pointer">
          <span class="block text-xs font-bold text-espresso truncate">${escapeHTML(ev.title)}</span>
          <span class="block text-[11px] text-umber">${escapeHTML(ev.area)} · ${escapeHTML(ev.time)}</span>
        </button>
        <a href="https://www.google.com/maps/dir/?api=1&destination=${ev.lat},${ev.lng}" target="_blank" rel="noopener"
           aria-label="Directions to ${escapeHTML(ev.title)}"
           class="px-2.5 py-1.5 rounded-lg bg-sand warm-border text-[11px] font-mono font-bold text-espresso hover:bg-ochre focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso transition shrink-0">Go ↗</a>
      </div>
    `).join('');
  }
}

function focusMapPin(id) {
  const ev = state.events.find(e => e.id === id);
  if (!ev) return;
  document.getElementById('mapFocusLabel').textContent = `${ev.title} · ${ev.area}`;
  const marker = eventMarkersById[id];
  if (mapLayer && typeof mapLayer.zoomToShowLayer === 'function' && marker) {
    mapLayer.zoomToShowLayer(marker, () => marker.openPopup());
  } else if (mapInstance) {
    mapInstance.flyTo([ev.lat, ev.lng], 14, { duration: 0.7 });
    if (marker) marker.openPopup();
  }
}

function toggleJoinEvent(id) {
  const ev = state.events.find(e => e.id === id);
  if (!ev) return;
  if (ev.userJoined) {
    ev.userJoined = false;
    ev.joined = Math.max(1, ev.joined - 1);
    state.tickets = state.tickets.filter(t => t.id !== ev.id);
    showToast(`Left "${ev.title}"`, 'crimson');
  } else {
    if (ev.joined >= ev.max) return showToast('This drop is full!', 'crimson');
    ev.userJoined = true;
    ev.joined += 1;
    const code = 'ESC-' + Math.random().toString(36).substring(2, 6).toUpperCase();
    state.tickets.unshift({ id: ev.id, title: ev.title, meta: `${ev.area} · ${ev.time}`, code, fee: ev.fee });

    const chatId = `chat-${ev.id}`;
    if (!state.chats[chatId]) {
      state.chats[chatId] = {
        id: chatId, name: ev.title, sub: `Drop Group · ${ev.area}`,
        pinnedPlan: `${ev.area} · ${ev.time}`, lat: ev.lat, lng: ev.lng,
        messages: [{ from: 'them', sender: ev.host, text: `Welcome to ${ev.title}! Drop a hi before we meet at ${ev.area}.`, time: 'Just now' }]
      };
    }
    showToast(`Spot confirmed! Pass ${code} added to Hub`, 'sage');
  }
  saveState();
  renderSidebarTicket();
  updateBadges();
  invalidateAndRender('pulse-list', 'pulse-map', 'hub-chats', 'hub-perks', 'hub-passport');
}

function submitHostDrop() {
  const title = document.getElementById('hostTitle').value.trim();
  const category = document.getElementById('hostCategory').value;
  const area = document.getElementById('hostArea').value.trim() || 'Chennai';
  const time = document.getElementById('hostTime').value.trim() || 'Tonight, 7:00 PM';
  const max = Math.max(2, parseInt(document.getElementById('hostMax').value, 10) || 10);
  const fee = Math.max(0, parseInt(document.getElementById('hostFee').value, 10) || 0);
  const tag = document.getElementById('hostTag').value;

  if (!title) return showToast('Please enter a drop title', 'crimson');

  const newEv = {
    id: 'ev-' + Date.now(), title, category, area, time, joined: 1, max, fee, tag,
    host: state.user.name,
    lat: 13.0418 + (Math.random() - 0.5) * 0.05,
    lng: 80.2450 + (Math.random() - 0.5) * 0.05,
    userJoined: true
  };
  state.events.unshift(newEv);
  state.tickets.unshift({ id: newEv.id, title: newEv.title, meta: `Host · ${area} · ${time}`, code: 'HOST-' + Math.floor(1000 + Math.random() * 9000), fee: 0 });
  state.chats[`chat-${newEv.id}`] = {
    id: `chat-${newEv.id}`, name: newEv.title, sub: `Your Hosted Drop · ${area}`,
    pinnedPlan: `${area} · ${time}`, lat: newEv.lat, lng: newEv.lng,
    messages: [{ from: 'me', text: `Created "${title}"! Join in & say hi.`, time: 'Just now' }]
  };

  document.getElementById('hostTitle').value = '';
  document.getElementById('hostArea').value = '';
  closeModal('modal-host');
  cancelPulseSearchDebounce();
  state.pulseFilter = 'All';
  saveState();
  renderPulseFilters();
  renderSidebarTicket();
  updateBadges();
  markViewsDirty('pulse-list', 'pulse-map', 'hub-chats', 'hub-perks', 'hub-passport');
  switchTab('pulse');
  showToast(`"${title}" is now live across Chennai!`, 'sage');
}

// =========================================================================
// TAB 2: ARENA (LIVE TELECAST, TOURNAMENTS, TEAMS & TALENT)
// =========================================================================
function updateArenaPauseButton() {
  const btn = document.getElementById('btn-arena-pause');
  const icon = document.getElementById('arenaPauseIcon');
  const label = document.getElementById('arenaPauseLabel');
  if (!btn) return;
  setPressedState(btn, arenaUpdatesPaused);
  if (icon) icon.textContent = arenaUpdatesPaused ? 'play_arrow' : 'pause';
  if (label) label.textContent = arenaUpdatesPaused ? 'Resume Live Updates' : 'Pause Live Updates';
}

function toggleArenaLiveUpdates() {
  arenaUpdatesPaused = !arenaUpdatesPaused;
  updateArenaPauseButton();
  if (arenaUpdatesPaused) {
    lastTickTimestamp = null;
  } else {
    lastTickTimestamp = Date.now();
  }
  syncLiveTickerLifecycle();
  announceStatus(
    'arenaLiveStatus',
    arenaUpdatesPaused ? 'Arena live updates paused.' : 'Arena live updates resumed.'
  );
}

function createLiveChatItem(c) {
  const row = document.createElement('div');
  row.className = 'flex gap-2';
  row.innerHTML = `
    <span class="font-mono font-bold text-ochreText shrink-0">@${escapeHTML(c.user)}:</span>
    <span class="text-espresso">${escapeHTML(c.text)}</span>`;
  return row;
}

function selectLiveMatch(idx) {
  state.activeLiveIdx = idx;
  [0, 1].forEach(i => {
    const pill = document.getElementById(`match-pill-${i}`);
    const active = i === idx;
    pill.className = active
      ? 'px-3.5 py-1.5 rounded-xl text-xs font-bold bg-crimson text-white transition shadow-sm'
      : 'px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-ivory text-umber warm-border hover:text-espresso transition';
    setPressedState(pill, active);
  });
  renderLiveTheater();
}

function renderLiveTheater() {
  const m = LIVE_MATCHES[state.activeLiveIdx] || LIVE_MATCHES[0];
  document.getElementById('liveTournamentName').textContent = m.tournament;
  document.getElementById('liveVenue').textContent = m.venue;
  document.getElementById('liveHomeBadge').textContent = m.home.badge;
  document.getElementById('liveHomeName').textContent = m.home.name;
  document.getElementById('liveHomeArea').textContent = m.home.area;
  document.getElementById('liveHomeScore').textContent = m.home.score;
  document.getElementById('liveAwayBadge').textContent = m.away.badge;
  document.getElementById('liveAwayName').textContent = m.away.name;
  document.getElementById('liveAwayArea').textContent = m.away.area;
  document.getElementById('liveAwayScore').textContent = m.away.score;
  document.getElementById('liveViewers').textContent = m.viewers;
  document.getElementById('liveCheers').textContent = m.cheers;
  document.getElementById('liveSponsorText').textContent = m.sponsor;
  document.getElementById('liveClock').textContent = formatClock(m.minutes, m.seconds);
  document.getElementById('liveCommentary').textContent = m.commentary[commentaryIndex % m.commentary.length];

  const chatBox = document.getElementById('liveChatFeed');
  chatBox.replaceChildren(...m.chat.map(createLiveChatItem));
  chatBox.scrollTop = chatBox.scrollHeight;
}

function formatClock(min, sec) {
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function cheerLiveMatch() {
  const m = LIVE_MATCHES[state.activeLiveIdx];
  m.cheers += 1;
  document.getElementById('liveCheers').textContent = m.cheers;
  showToast(`Cheered for ${m.tournament}! 👏`, 'ochre');
}

function sendLiveChat() {
  const input = document.getElementById('liveChatInput');
  const text = input.value.trim();
  if (!text) return;
  const newMsg = { user: state.user.name.toLowerCase(), text };
  LIVE_MATCHES[state.activeLiveIdx].chat.push(newMsg);
  input.value = '';
  const chatBox = document.getElementById('liveChatFeed');
  chatBox.appendChild(createLiveChatItem(newMsg));
  chatBox.scrollTop = chatBox.scrollHeight;
}

function endorseTalent(talentId) {
  const t = state.talents.find(x => x.id === talentId);
  if (t) showToast(`Endorsed ${t.name} on Chennai Scout Radar!`, 'plum');
}

function renderArenaLists() {
  document.getElementById('tournamentList').innerHTML = state.tournaments.map(t => `
    <div class="p-4 rounded-2xl paper-card flex flex-col justify-between gap-4">
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-[10px] font-mono px-2 py-0.5 rounded bg-sageSoft text-sage uppercase font-bold">${escapeHTML(t.sport)}</span>
          <span class="text-xs font-mono text-umber">${escapeHTML(t.date)}</span>
        </div>
        <h3 class="font-serif font-bold text-base text-espresso leading-snug">${escapeHTML(t.name)}</h3>
        <p class="text-[11px] text-umber">${escapeHTML(t.venue)}</p>
        <div class="pt-2 space-y-1 text-xs font-mono">
          <div class="flex justify-between"><span class="text-umber">Prize</span><span class="text-ochreText font-bold">${escapeHTML(t.prize)}</span></div>
          <div class="flex justify-between"><span class="text-umber">Entry</span><span class="text-espresso font-bold">₹${t.fee}</span></div>
          <div class="flex justify-between"><span class="text-umber">Slots</span><span class="text-sage font-bold">${t.slotsLeft} left</span></div>
        </div>
      </div>
      <button data-action="open-tournament-modal" data-target="${escapeHTML(t.id)}" class="w-full py-2.5 rounded-xl text-xs font-bold transition shadow-sm ${
        t.registered ? 'bg-sageSoft text-sage border border-sage/35' : 'bg-ochre hover:bg-ochreDark text-espresso'
      }">
        ${t.registered ? '✓ Registered' : 'Register / Free Agent'}
      </button>
    </div>`).join('');

  document.getElementById('teamLeaderboard').innerHTML = state.teams.map(team => `
    <tr class="hover:bg-parchment/60">
      <td class="py-3 font-mono ${team.rank === 1 ? 'text-ochreText font-bold' : 'text-umber'}">${team.rank}</td>
      <td class="py-3">
        <p class="font-bold text-espresso">${escapeHTML(team.name)}</p>
        <p class="text-[10px] text-umber">${escapeHTML(team.area)}</p>
      </td>
      <td class="py-3 text-umber">${escapeHTML(team.sport)}</td>
      <td class="py-3 text-right font-mono text-espresso">${team.w}-${team.l}</td>
      <td class="py-3 text-right font-mono font-bold text-sage">${team.pts}</td>
    </tr>`).join('');

  document.getElementById('talentSpotlight').innerHTML = state.talents.map(p => `
    <div class="p-3.5 rounded-xl bg-parchment warm-border flex items-center justify-between gap-3">
      <div>
        <div class="flex items-center gap-2">
          <p class="text-sm font-bold text-espresso">${escapeHTML(p.name)}</p>
          <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-plumSoft text-plum font-bold">${escapeHTML(p.badge)}</span>
        </div>
        <p class="text-[11px] text-umber mt-0.5">${escapeHTML(p.team)} · ${escapeHTML(p.stat)}</p>
      </div>
      <button data-action="endorse-talent" data-target="${escapeHTML(p.id)}" class="px-2.5 py-1.5 rounded-lg bg-ivory warm-border text-[11px] font-bold text-espresso hover:border-plum hover:text-plum transition shrink-0">
        Endorse
      </button>
    </div>`).join('');
}

function openTournamentModal(id) {
  const t = state.tournaments.find(x => x.id === id);
  if (!t) return;
  if (t.registered) return showToast('Already registered! View pass in Hub → Perks & Passes.', 'sage');
  selectedTournamentId = id;
  const platformFee = state.user.isPro ? 0 : Math.round(t.fee * 0.1);
  document.getElementById('tournModalTitle').textContent = t.name;
  document.getElementById('tournModalDetails').innerHTML = `
    <div class="flex justify-between"><span class="text-umber">Venue</span><span class="font-semibold text-espresso">${escapeHTML(t.venue)}</span></div>
    <div class="flex justify-between"><span class="text-umber">Entry Fee</span><span class="font-mono font-bold">₹${t.fee}</span></div>
    <div class="flex justify-between"><span class="text-umber">ESC Platform Fee (10%)</span><span class="font-mono font-bold ${platformFee === 0 ? 'text-sage' : ''}">${platformFee === 0 ? '₹0 (ESC+)' : '₹' + platformFee}</span></div>
    <div class="flex justify-between pt-2 warm-border-t font-bold"><span>Total Payable</span><span class="font-mono text-sage">₹${t.fee + platformFee}</span></div>`;
  openModal('modal-tournament');
}

function confirmTournamentJoin() {
  const t = state.tournaments.find(x => x.id === selectedTournamentId);
  if (!t) return;
  const teamName = document.getElementById('tournTeamInput').value.trim() || state.user.name;
  const regType = document.getElementById('tournRegType').value;
  t.registered = true;
  t.slotsLeft = Math.max(0, t.slotsLeft - 1);
  const code = 'ARENA-' + Math.floor(1000 + Math.random() * 9000);
  state.tickets.unshift({
    id: t.id, title: t.name,
    meta: `${regType === 'freeagent' ? 'Free Agent' : 'Squad: ' + teamName} · ${t.date}`,
    code, fee: t.fee
  });
  closeModal('modal-tournament');
  saveState();
  renderSidebarTicket();
  invalidateAndRender('arena', 'hub-perks', 'hub-passport');
  showToast(`Registered for ${t.name}! Pass ${code} issued.`, 'sage');
}

// =========================================================================
// TAB 3: CONNECT (WITH BIDIRECTIONAL INCLUSIVE SAFE-GRAPH FOR SPARK)
// =========================================================================
function setConnectMode(mode) {
  state.connectMode = mode;
  saveState();
  invalidateAndRender('connect');
}

function setConnectIdentityFilter(tag) {
  state.connectIdentityFilter = tag;
  saveState();
  invalidateAndRender('connect');
}

function userInterestedGenders() {
  const g = state.user.gender || 'Man';
  const o = state.user.orientation || 'All';
  if (o === 'Straight') return g === 'Man' ? ['Woman'] : ['Man'];
  if (o === 'Gay') return ['Man', 'Non-Binary'];
  if (o === 'Lesbian') return ['Woman', 'Non-Binary'];
  return ['Man', 'Woman', 'Non-Binary'];
}

function renderConnect() {
  document.querySelectorAll('.cmode-btn').forEach(btn => {
    const active = btn.dataset.cmode === state.connectMode;
    btn.className = `cmode-btn px-4 py-1.5 rounded-lg text-xs font-bold transition ${
      active ? 'bg-espresso text-ivory shadow-sm' : 'text-umber hover:text-espresso'
    }`;
    setPressedState(btn, active);
  });

  const filterTags = ['All', 'LGBTQ+ Friendly', 'Queer', 'Women', 'Men', 'Non-Binary', 'Introvert', 'Extrovert'];
  const filterBar = document.getElementById('identityFilterBar');
  filterBar.innerHTML = filterTags.map(tag => {
    const active = state.connectIdentityFilter === tag;
    return `<button data-action="set-connect-identity-filter" data-target="${escapeHTML(tag)}" data-identity-filter="${escapeHTML(tag)}" class="px-3 py-1 rounded-full text-[11px] font-semibold transition ${
      active ? 'bg-plum text-white' : 'bg-parchment warm-border text-umber hover:text-espresso'
    }">${escapeHTML(tag)}</button>`;
  }).join('');
  filterBar.querySelectorAll('button[data-identity-filter]').forEach(btn => {
    setPressedState(btn, btn.dataset.identityFilter === state.connectIdentityFilter);
  });

  const myTargets = userInterestedGenders();
  const myGender = state.user.gender || 'Man';
  document.getElementById('safeGraphNote').textContent = state.connectMode === 'spark'
    ? `Bidirectional Safe-Graph (${myGender} · ${state.user.orientation || 'All'})`
    : 'Public venues only · Safe Graph ON';

  const filtered = state.people.filter(p => {
    const modeOk = p.mode === state.connectMode;
    const idOk = state.connectIdentityFilter === 'All' || p.tags.includes(state.connectIdentityFilter);
    if (state.connectMode === 'spark') {
      const mutualOk = myTargets.includes(p.gender) && (p.interestedIn || []).includes(myGender);
      return modeOk && idOk && mutualOk;
    }
    return modeOk && idOk;
  });

  const grid = document.getElementById('connectGrid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="col-span-full p-8 rounded-2xl paper-card text-center text-xs text-umber space-y-2">
      <p class="font-serif font-bold text-base text-espresso">No profiles match that exact filter</p>
      <p>Switch to "All" above or update your Spark Safe-Graph preference inside Hub → Passport.</p>
    </div>`;
    return;
  }

  grid.innerHTML = filtered.map(p => `
    <article class="p-5 rounded-2xl paper-card hover:border-ochre/70 transition flex flex-col justify-between gap-4">
      <div class="space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-11 h-11 rounded-2xl bg-ochreSoft/90 border border-ochre/35 flex items-center justify-center font-serif font-extrabold text-base text-espresso">
              ${escapeHTML(p.name[0])}
            </div>
            <div>
              <h3 class="font-serif font-bold text-lg text-espresso leading-tight">${escapeHTML(p.name)}</h3>
              <p class="text-[11px] text-umber">${escapeHTML(p.area)}</p>
            </div>
          </div>
          <span class="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-sageSoft text-sage">${p.reliability}% Show-Up</span>
        </div>

        <p class="text-xs text-espresso/85 leading-relaxed">${escapeHTML(p.bio)}</p>

        <div class="flex flex-wrap gap-1.5">
          ${p.tags.slice(0, 3).map(t => `<span class="text-[10px] px-2 py-0.5 rounded-md bg-plumSoft text-plum font-semibold">${escapeHTML(t)}</span>`).join('')}
          ${p.interests.map(i => `<span class="text-[10px] px-2 py-0.5 rounded-md bg-parchment warm-border text-umber font-medium">${escapeHTML(i)}</span>`).join('')}
        </div>

        <div class="p-3 rounded-xl bg-parchment warm-border text-[11px] text-espresso">
          <span class="text-ochreText font-mono text-[10px] font-bold uppercase block mb-0.5">Ideal IRL Hangout</span>
          ${escapeHTML(p.planIdea)}
        </div>
      </div>

      <div class="flex gap-2 pt-2">
        <button data-action="open-smart-plan" data-target="${escapeHTML(p.id)}" class="flex-1 py-2.5 rounded-xl bg-sand warm-border hover:border-plum text-xs font-bold text-espresso flex items-center justify-center gap-1.5 transition">
          ${renderIcon('auto_awesome', 'text-[15px] text-plum')} Smart Plan
        </button>
        <button data-action="start-chat-with-person" data-target="${escapeHTML(p.id)}" class="flex-1 py-2.5 rounded-xl bg-ochre hover:bg-ochreDark text-espresso font-bold text-xs transition shadow-sm">
          Connect &amp; Chat
        </button>
      </div>
    </article>`).join('');
}

async function openSmartPlan(personId) {
  const p = state.people.find(x => x.id === personId);
  if (!p) return;
  document.getElementById('planModalTitle').textContent = `Chennai Plan with ${p.name}`;
  document.getElementById('planModalReason').textContent = escApiKey
    ? 'Generating tailored public-venue plan via Gemini 3.5 Flash-Lite...'
    : `Built around ${p.name}'s vibe (${p.interests.join(', ')}) near ${p.area} — low-pressure public venues with Show-Up accountability.`;

  const steps = [
    { time: '5:30 PM', place: p.area.split('·')[0].trim() + ' Meet Spot', note: p.planIdea },
    { time: '7:00 PM', place: 'The Brew Room / Writer’s Café', note: 'Redeem your ESC 25% group coffee perk while debriefing.' },
    { time: '8:15 PM', place: 'Public Sunset Wrap-Up', note: 'Safe, well-lit public finish — check in on ESC to earn +1 Show-Up rep.' }
  ];
  document.getElementById('planModalSteps').innerHTML = steps.map((s, idx) => `
    <div class="p-3 rounded-xl bg-parchment warm-border flex gap-3">
      <span class="w-6 h-6 rounded-lg bg-ochreSoft text-espresso font-mono text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
      <div class="text-xs">
        <p class="font-bold text-espresso">${escapeHTML(s.place)} <span class="font-mono text-umber font-normal">· ${s.time}</span></p>
        <p class="text-umber mt-0.5">${escapeHTML(s.note)}</p>
      </div>
    </div>`).join('');

  const confirmBtn = document.getElementById('planConfirmBtn');
  confirmBtn.dataset.action = 'confirm-smart-plan';
  confirmBtn.dataset.target = personId;
  openModal('modal-plan');

  if (escApiKey) {
    const aiReason = await callGeminiOptional(
      `Write 2 warm sentences on why ${state.user.name} and ${p.name} in Chennai will click over ${p.interests.join(', ')} at ${p.area}.`,
      120
    );
    if (aiReason) document.getElementById('planModalReason').textContent = aiReason;
  }
}

function confirmSmartPlan(personId) {
  const p = state.people.find(x => x.id === personId);
  if (!p) return;
  closeModal('modal-plan');
  startChatWithPerson(personId, `Hey ${p.name}! ESC curated a chill Chennai plan for us: ${p.planIdea}. Down this week?`);
}

function startChatWithPerson(personId, initialMsg = null) {
  const p = state.people.find(x => x.id === personId);
  if (!p) return;
  const chatId = `chat-${p.id}`;
  if (!state.chats[chatId]) {
    state.chats[chatId] = {
      id: chatId, name: p.name, sub: `${p.mode.toUpperCase()} · ${p.area}`,
      pinnedPlan: p.planIdea, lat: 13.0418, lng: 80.2450,
      messages: [{ from: 'them', text: `Hey ${state.user.name}! Saw we connected on ESC. Always down for ${p.interests[0].toLowerCase()} around Chennai!`, time: 'Just now' }]
    };
  }
  if (initialMsg) state.chats[chatId].messages.push({ from: 'me', text: initialMsg, time: 'Just now' });
  state.activeChatId = chatId;
  saveState();
  updateBadges();
  markViewsDirty('hub-chats');
  switchTab('hub', 'chats');
}

// =========================================================================
// TAB 4: HUB (CHATS, PERKS WALLET & PASSPORT)
// =========================================================================
function setHubSubTab(sub) {
  state.hubSubTab = sub;
  ['chats', 'perks', 'passport'].forEach(k => {
    document.getElementById(`hub-${k}`).classList.toggle('hidden', k !== sub);
  });
  document.querySelectorAll('.htab-btn').forEach(btn => {
    const active = btn.dataset.htab === sub;
    btn.className = `htab-btn px-4 py-1.5 rounded-lg text-xs font-bold transition ${
      active ? 'bg-espresso text-ivory shadow-sm' : 'text-umber hover:text-espresso'
    }`;
    setPressedState(btn, active);
  });
  renderViewIfDirty(`hub-${sub}`);
}

function renderHub() {
  renderViewIfDirty(`hub-${state.hubSubTab || 'chats'}`);
}

function renderChatThreads() {
  const container = document.getElementById('chatThreadList');
  const threads = Object.values(state.chats);
  if (!state.chats[state.activeChatId] && threads.length) state.activeChatId = threads[0].id;

  container.innerHTML = threads.map(th => {
    const active = th.id === state.activeChatId;
    const last = th.messages[th.messages.length - 1];
    return `
      <button data-action="select-chat-thread" data-target="${escapeHTML(th.id)}" data-thread-id="${escapeHTML(th.id)}" class="w-full text-left p-3 rounded-xl transition flex items-center gap-3 ${
        active ? 'bg-ochreSoft/70 warm-border border-ochre/50' : 'hover:bg-parchment'
      }">
        <div class="w-10 h-10 rounded-xl bg-sandDeep flex items-center justify-center font-serif font-bold text-sm text-espresso shrink-0">
          ${escapeHTML(th.name[0])}
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <p class="text-xs font-bold text-espresso truncate">${escapeHTML(th.name)}</p>
            <span class="text-[10px] font-mono text-umber">${escapeHTML(last?.time || '')}</span>
          </div>
          <p class="text-[11px] text-umber truncate mt-0.5">${escapeHTML(last?.text || 'Start chatting...')}</p>
        </div>
      </button>`;
  }).join('');
  container.querySelectorAll('button[data-thread-id]').forEach(btn => {
    setPressedState(btn, btn.dataset.threadId === state.activeChatId);
  });
}

function selectChatThread(id) {
  state.activeChatId = id;
  saveState();
  invalidateAndRender('hub-chats');
}

function createChatMessageItem(m) {
  const wrap = document.createElement('div');
  wrap.className = `flex ${m.from === 'me' ? 'justify-end' : 'justify-start'}`;
  wrap.innerHTML = `
    <div class="max-w-[80%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed shadow-sm ${
      m.from === 'me' ? 'bg-espresso text-ivory rounded-br-sm' : 'bg-ivory warm-border text-espresso rounded-bl-sm'
    }">
      ${m.sender ? `<p class="text-[10px] font-mono font-bold text-ochreText mb-0.5">${escapeHTML(m.sender)}</p>` : ''}
      <p>${escapeHTML(m.text)}</p>
      <p class="text-[9px] mt-1 ${m.from === 'me' ? 'text-ivory/60' : 'text-umber'}">${escapeHTML(m.time)}</p>
    </div>`;
  return wrap;
}

function renderActiveChat() {
  const th = state.chats[state.activeChatId];
  if (!th) return;
  document.getElementById('chatHeaderTitle').textContent = th.name;
  document.getElementById('chatHeaderSub').textContent = th.sub;

  const pin = document.getElementById('chatPinnedPlan');
  if (th.pinnedPlan) {
    pin.classList.remove('hidden');
    document.getElementById('chatPinnedPlanText').textContent = `📍 Plan: ${th.pinnedPlan}`;
    document.getElementById('chatPinnedDirections').href = `https://www.google.com/maps/dir/?api=1&destination=${th.lat || 13.0418},${th.lng || 80.2341}`;
  } else {
    pin.classList.add('hidden');
  }

  const box = document.getElementById('chatMessagesBox');
  box.replaceChildren(...th.messages.map(createChatMessageItem));
  box.scrollTop = box.scrollHeight;
}

async function sendThreadMessage() {
  const input = document.getElementById('chatMessageInput');
  const text = input.value.trim();
  const th = state.chats[state.activeChatId];
  if (!text || !th) return;

  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const userMsg = { from: 'me', text, time: now };
  th.messages.push(userMsg);
  input.value = '';
  saveState();
  if (isViewVisible('hub-chats')) {
    renderChatThreads();
    const box = document.getElementById('chatMessagesBox');
    box.appendChild(createChatMessageItem(userMsg));
    box.scrollTop = box.scrollHeight;
  } else {
    markViewsDirty('hub-chats');
  }

  const aiReply = await callGeminiOptional(
    `You are ${th.name} chatting casually in Chennai on ESC about "${th.pinnedPlan || 'a meetup'}". Reply warmly in 1 short sentence to: "${text}"`,
    80
  );
  setTimeout(() => {
    const fallbacks = [
      `Sounds awesome! Locking in my calendar for ${th.pinnedPlan || 'Chennai'} 🙌`,
      `Count me in! Let's redeem that Brew Room filter coffee perk after.`,
      `Perfect — see you there! Protecting my 98% Show-Up Score 😄`
    ];
    const replyMsg = {
      from: 'them',
      text: aiReply || fallbacks[Math.floor(Math.random() * fallbacks.length)],
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    th.messages.push(replyMsg);
    saveState();
    if (isViewVisible('hub-chats')) {
      renderChatThreads();
      if (state.activeChatId === th.id) {
        const activeBox = document.getElementById('chatMessagesBox');
        activeBox.appendChild(createChatMessageItem(replyMsg));
        activeBox.scrollTop = activeBox.scrollHeight;
      }
    } else {
      markViewsDirty('hub-chats');
    }
  }, aiReply ? 250 : 850);
}

function insertIcebreaker() {
  const th = state.chats[state.activeChatId];
  if (!th) return;
  const openers = [
    `Hey ${th.name}! Quick vote: filter coffee or cold brew before we start?`,
    `Ready for ${th.pinnedPlan || 'a Chennai adventure'} this week? What time works best?`,
    `Promise zero flaking — my 98% Show-Up Score is on the line 😄`
  ];
  document.getElementById('chatMessageInput').value = openers[Math.floor(Math.random() * openers.length)];
  document.getElementById('chatMessageInput').focus();
}

// =========================================================================
// PERKS & TICKETS
// =========================================================================
function claimPerk(perkId) {
  const perk = state.perks.find(p => p.id === perkId);
  if (!perk) return;
  if (state.claimedPerks[perkId]) return showToast(`Already claimed! Code: ${state.claimedPerks[perkId]}`, 'ochre');
  if (perk.left <= 0) return showToast('All perks claimed for today!', 'crimson');
  perk.left -= 1;
  const code = 'ESC-' + perk.brand.replace(/[^A-Z]/gi, '').slice(0, 4).toUpperCase() + '-' + Math.floor(100 + Math.random() * 899);
  state.claimedPerks[perkId] = code;
  saveState();
  updateBadges();
  invalidateAndRender('hub-perks', 'hub-passport');
  showToast(`Perk claimed! Show ${code} at ${perk.brand}`, 'ochre');
}

function renderPerksAndTickets() {
  const ticketsEl = document.getElementById('myTicketsList');
  if (!state.tickets.length) {
    ticketsEl.innerHTML = `<div class="col-span-full p-5 rounded-2xl paper-card text-xs text-umber">No active passes yet. Join a drop in Pulse or enter a Chennai competition in Arena!</div>`;
  } else {
    ticketsEl.innerHTML = state.tickets.map(t => `
      <div class="p-4 rounded-2xl paper-card border-l-4 border-l-sage flex items-center justify-between gap-3">
        <div>
          <p class="font-serif font-bold text-base text-espresso">${escapeHTML(t.title)}</p>
          <p class="text-xs text-umber mt-0.5">${escapeHTML(t.meta)}</p>
        </div>
        <div class="text-right shrink-0">
          <span class="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-sageSoft text-sage">${escapeHTML(t.code)}</span>
          <p class="text-[10px] font-mono text-umber mt-1">${t.fee === 0 ? 'FREE' : '₹' + t.fee}</p>
        </div>
      </div>`).join('');
  }

  document.getElementById('claimedPerkCounter').textContent = `${Object.keys(state.claimedPerks).length} Claimed`;
  document.getElementById('perksGrid').innerHTML = state.perks.map(p => {
    const code = state.claimedPerks[p.id];
    return `
      <div class="p-4 rounded-2xl paper-card flex flex-col justify-between gap-3">
        <div>
          <div class="flex items-center justify-between">
            <span class="font-serif font-bold text-base text-espresso">${escapeHTML(p.brand)}</span>
            <span class="text-[10px] font-mono text-umber">${p.left} left</span>
          </div>
          <p class="text-xs text-ochreText font-bold mt-1">${escapeHTML(p.deal)}</p>
          <p class="text-[11px] text-umber mt-0.5">📍 ${escapeHTML(p.area)}</p>
        </div>
        <div class="flex items-center justify-between gap-2 pt-2.5 warm-border-t">
          ${code
            ? `<span class="font-mono text-xs font-bold text-sage">CODE: ${escapeHTML(code)}</span>`
            : `<button data-action="claim-perk" data-target="${escapeHTML(p.id)}" class="px-3.5 py-1.5 rounded-lg bg-ochre hover:bg-ochreDark text-espresso font-bold text-xs transition shadow-sm">Claim Perk</button>`
          }
          <a href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}" target="_blank" rel="noopener" class="text-[11px] font-mono font-semibold text-umber hover:text-espresso">Directions ↗</a>
        </div>
      </div>`;
  }).join('');
}

// =========================================================================
// PASSPORT & RIGHT SIDEBAR CONCIERGE
// =========================================================================
function renderRailProfile() {
  const u = state.user;
  document.getElementById('railAvatar').textContent = u.name[0]?.toUpperCase() || 'A';
  document.getElementById('railName').textContent = u.name;
  document.getElementById('railProBadge').classList.toggle('hidden', !u.isPro);
}

function renderPassport() {
  const u = state.user;

  document.getElementById('passportAvatar').textContent = u.name[0]?.toUpperCase() || 'A';
  document.getElementById('passportName').textContent = u.name;
  document.getElementById('passportMeta').textContent = `${u.area} · ${u.identity.join(' · ') || 'Chennai Explorer'}`;
  document.getElementById('passportProTag').classList.toggle('hidden', !u.isPro);
  document.getElementById('passportUpgradeBtn').classList.toggle('hidden', u.isPro);

  document.getElementById('statCheckins').textContent = u.checkins;
  document.getElementById('statPasses').textContent = state.tickets.length;
  document.getElementById('statPerks').textContent = Object.keys(state.claimedPerks).length;

  document.getElementById('editName').value = u.name;
  document.getElementById('editArea').value = u.area;
  document.getElementById('editGender').value = u.gender || 'Man';
  document.getElementById('editOrientation').value = u.orientation || 'All';
  document.getElementById('escGeminiKey').value = escApiKey;
  updateAiPill();

  const chipsEl = document.getElementById('editIdentityChips');
  chipsEl.innerHTML = IDENTITY_TAGS.map(tag => {
    const active = u.identity.includes(tag);
    return `<button type="button" aria-pressed="${active}" data-action="toggle-user-identity" data-target="${escapeHTML(tag)}" data-identity-tag="${escapeHTML(tag)}" class="px-3 py-1 rounded-full text-xs font-semibold transition ${
      active ? 'bg-plum text-white' : 'bg-parchment warm-border text-umber hover:text-espresso'
    }">${escapeHTML(tag)}</button>`;
  }).join('');
  chipsEl.querySelectorAll('button[data-identity-tag]').forEach(btn => {
    setPressedState(btn, u.identity.includes(btn.dataset.identityTag));
  });
}

function toggleUserIdentity(tag) {
  const idx = state.user.identity.indexOf(tag);
  if (idx >= 0) state.user.identity.splice(idx, 1);
  else state.user.identity.push(tag);
  saveState();
  invalidateAndRender('hub-passport');
}

function savePassport() {
  const name = document.getElementById('editName').value.trim();
  if (!name) return showToast('Display name cannot be empty', 'crimson');
  state.user.name = name;
  state.user.area = document.getElementById('editArea').value;
  state.user.gender = document.getElementById('editGender').value;
  state.user.orientation = document.getElementById('editOrientation').value;
  saveState();
  renderRailProfile();
  invalidateAndRender('hub-passport', 'connect');
  showToast('Chennai Passport & Safe-Graph updated!', 'sage');
}

function activatePro() {
  state.user.isPro = true;
  closeModal('modal-pro');
  saveState();
  renderRailProfile();
  invalidateAndRender('hub-passport');
  showToast('ESC+ Activated! 0% booking fees unlocked.', 'ochre');
}

async function runConcierge(mood) {
  const box = document.getElementById('conciergeResult');
  const pick = CONCIERGE_RECOMMENDATIONS[mood];
  if (!pick) return;
  announceStatus(box, pick.text, {
    html: `<p>${escapeHTML(pick.text)}</p><button id="conciergeGoBtn" data-action="concierge-go" data-target="${escapeHTML(mood)}" class="text-ochreText font-mono text-[11px] font-bold underline">Jump there →</button>`
  });
}

function renderSidebarTicket() {
  const el = document.getElementById('sideNextTicket');
  if (!state.tickets.length) {
    el.innerHTML = 'No active drops yet. Join one from Pulse!';
    return;
  }
  const t = state.tickets[0];
  el.innerHTML = `
    <p class="font-bold text-espresso">${escapeHTML(t.title)}</p>
    <p class="text-[11px] text-umber mt-0.5">${escapeHTML(t.meta)}</p>
    <span class="inline-block mt-2 font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-sageSoft text-sage">${escapeHTML(t.code)}</span>`;
}

function updateBadges() {
  document.getElementById('badge-chats').textContent = Object.keys(state.chats).length;
  const evBadge = document.getElementById('badge-events');
  if (evBadge) evBadge.textContent = state.events.length;
  const brewPerk = state.perks.find(p => p.id === 'perk-brew');
  const brewLeftEl = document.getElementById('brewPerksLeft');
  if (brewPerk && brewLeftEl) brewLeftEl.textContent = brewPerk.left;
}

// =========================================================================
// DELEGATED EVENT LISTENERS (STRICT CSP — ZERO INLINE HANDLERS)
// =========================================================================
function handleDocumentClick(event) {
  if (event.target instanceof Element && event.target.dataset.modalBackdrop) {
    closeModal(event.target.dataset.modalBackdrop);
    return;
  }

  if (!(event.target instanceof Element)) return;
  if (event.target.closest('[data-stop-propagation]')) return;

  const actionEl = event.target.closest('[data-action]');
  if (!actionEl) return;

  const action = actionEl.dataset.action;
  const target = actionEl.dataset.target;

  switch (action) {
    case 'open-modal':
      openModal(target);
      break;
    case 'close-modal':
      closeModal(target);
      break;
    case 'switch-tab':
      switchTab(target, actionEl.dataset.subtab || null);
      break;
    case 'set-pulse-mode':
      setPulseMode(target);
      break;
    case 'set-pulse-filter':
      setPulseFilter(target);
      break;
    case 'toggle-join-event':
      toggleJoinEvent(target);
      break;
    case 'focus-map-pin':
      focusMapPin(target);
      break;
    case 'submit-host-drop':
      submitHostDrop();
      break;
    case 'claim-perk':
      claimPerk(target);
      break;
    case 'select-live-match':
      selectLiveMatch(parseInt(target, 10));
      break;
    case 'toggle-arena-live-updates':
      toggleArenaLiveUpdates();
      break;
    case 'cheer-live-match':
      cheerLiveMatch();
      break;
    case 'send-live-chat':
      sendLiveChat();
      break;
    case 'open-tournament-modal':
      openTournamentModal(target);
      break;
    case 'confirm-tournament-join':
      confirmTournamentJoin();
      break;
    case 'endorse-talent':
      endorseTalent(target);
      break;
    case 'set-connect-mode':
      setConnectMode(target);
      break;
    case 'set-connect-identity-filter':
      setConnectIdentityFilter(target);
      break;
    case 'open-smart-plan':
      openSmartPlan(target);
      break;
    case 'confirm-smart-plan':
      confirmSmartPlan(target);
      break;
    case 'start-chat-with-person':
      startChatWithPerson(target);
      break;
    case 'set-hub-subtab':
      setHubSubTab(target);
      break;
    case 'select-chat-thread':
      selectChatThread(target);
      break;
    case 'insert-icebreaker':
      insertIcebreaker();
      break;
    case 'send-thread-message':
      sendThreadMessage();
      break;
    case 'toggle-user-identity':
      toggleUserIdentity(target);
      break;
    case 'save-passport':
      savePassport();
      break;
    case 'reset-demo-state':
      resetDemoState();
      break;
    case 'test-gemini-key':
      testEscGeminiKey();
      break;
    case 'save-gemini-key':
      saveEscGeminiKey();
      break;
    case 'clear-gemini-key':
      clearEscGeminiKey();
      break;
    case 'activate-pro':
      activatePro();
      break;
    case 'run-concierge':
      runConcierge(target);
      break;
    case 'concierge-go':
      CONCIERGE_RECOMMENDATIONS[target]?.action();
      break;
    default:
      break;
  }
}

function handleDocumentInput(event) {
  if (!(event.target instanceof Element)) return;
  const action = event.target.dataset.inputAction;
  if (action === 'pulse-search') {
    onPulseSearchInput();
  }
}

function handleDocumentKeydown(event) {
  if (event.key !== 'Enter') return;
  if (!(event.target instanceof Element)) return;
  const action = event.target.dataset.enterAction;
  if (action === 'send-live-chat') {
    sendLiveChat();
  } else if (action === 'send-thread-message') {
    sendThreadMessage();
  }
}

function bindDelegatedEvents() {
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('input', handleDocumentInput);
  document.addEventListener('keydown', handleDocumentKeydown);
}

// =========================================================================
// LIVE MATCH TICKER LOOP
// =========================================================================
const desktopSidebarMediaQuery = window.matchMedia('(min-width: 1280px)');
let tickerId = null;
let lastTickTimestamp = null;
let tickerListenersBound = false;

function setTextIfChanged(el, nextValue) {
  if (!el) return;
  const nextText = String(nextValue);
  if (el.textContent !== nextText) {
    el.textContent = nextText;
  }
}

function isArenaTickerVisible() {
  const arenaView = document.getElementById('view-arena');
  return Boolean(arenaView && arenaView.classList.contains('active'));
}

function isSidebarTickerVisible() {
  return desktopSidebarMediaQuery.matches;
}

function shouldRunLiveTicker() {
  return !arenaUpdatesPaused && document.visibilityState === 'visible' && (isArenaTickerVisible() || isSidebarTickerVisible());
}

function advanceLiveMatches(now = Date.now()) {
  if (arenaUpdatesPaused) return;
  if (lastTickTimestamp === null) {
    lastTickTimestamp = now;
    return;
  }
  const elapsedSeconds = Math.floor((now - lastTickTimestamp) / 1000);
  if (elapsedSeconds <= 0) return;

  lastTickTimestamp += elapsedSeconds * 1000;

  const prevLeadTotalSec = LIVE_MATCHES[0].minutes * 60 + LIVE_MATCHES[0].seconds;
  LIVE_MATCHES.forEach(m => {
    const totalSeconds = m.minutes * 60 + m.seconds + elapsedSeconds;
    m.minutes = Math.floor(totalSeconds / 60);
    m.seconds = totalSeconds % 60;
  });
  const nextLeadTotalSec = prevLeadTotalSec + elapsedSeconds;
  const tenSecondSteps = Math.floor(nextLeadTotalSec / 10) - Math.floor(prevLeadTotalSec / 10);

  if (tenSecondSteps > 0) {
    commentaryIndex += tenSecondSteps;
    for (let i = 0; i < tenSecondSteps; i += 1) {
      LIVE_MATCHES[0].viewers = Math.max(1, LIVE_MATCHES[0].viewers + Math.floor(Math.random() * 3) - 1);
    }
  }
}

function syncVisibleTickerNodes() {
  if (document.visibilityState !== 'visible') return;

  if (isArenaTickerVisible()) {
    const cur = LIVE_MATCHES[state.activeLiveIdx] || LIVE_MATCHES[0];
    setTextIfChanged(document.getElementById('liveClock'), formatClock(cur.minutes, cur.seconds));
    setTextIfChanged(document.getElementById('liveViewers'), cur.viewers);
    setTextIfChanged(
      document.getElementById('liveCommentary'),
      cur.commentary[commentaryIndex % cur.commentary.length]
    );
  }

  if (isSidebarTickerVisible()) {
    setTextIfChanged(
      document.getElementById('sideClock'),
      formatClock(LIVE_MATCHES[0].minutes, LIVE_MATCHES[0].seconds)
    );
    setTextIfChanged(document.getElementById('sideViewers'), LIVE_MATCHES[0].viewers);
  }
}

function stopLiveTicker() {
  if (tickerId !== null) {
    clearInterval(tickerId);
    tickerId = null;
  }
}

function tickLiveMatches() {
  if (!shouldRunLiveTicker()) {
    stopLiveTicker();
    return;
  }
  advanceLiveMatches(Date.now());
  syncVisibleTickerNodes();
}

function syncLiveTickerLifecycle() {
  if (arenaUpdatesPaused) {
    lastTickTimestamp = null;
    stopLiveTicker();
  } else if (shouldRunLiveTicker()) {
    advanceLiveMatches(Date.now());
    syncVisibleTickerNodes();
    if (tickerId === null) {
      tickerId = setInterval(tickLiveMatches, 1000);
    }
  } else {
    if (lastTickTimestamp === null) {
      lastTickTimestamp = Date.now();
    }
    stopLiveTicker();
  }
}

function bindLiveTickerListeners() {
  if (tickerListenersBound) return;
  tickerListenersBound = true;
  document.addEventListener('visibilitychange', syncLiveTickerLifecycle);
  if (typeof desktopSidebarMediaQuery.addEventListener === 'function') {
    desktopSidebarMediaQuery.addEventListener('change', syncLiveTickerLifecycle);
  } else if (typeof desktopSidebarMediaQuery.addListener === 'function') {
    desktopSidebarMediaQuery.addListener(syncLiveTickerLifecycle);
  }
}

// =========================================================================
// BOOTSTRAP
// =========================================================================
function renderAll() {
  initModalDialogs();
  markAllViewsDirty();
  renderPulseFilters();
  renderRailProfile();
  renderSidebarTicket();
  updateBadges();
  switchTab('pulse');
  bindLiveTickerListeners();
  syncLiveTickerLifecycle();
  enforceA11yDefaults();
}

function initApp() {
  bindDelegatedEvents();
  renderAll();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
