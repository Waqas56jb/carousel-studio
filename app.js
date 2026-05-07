/* ═══════════════════════════════════════════════
   SoundStash Carousel Studio — app.js
   ═══════════════════════════════════════════════ */

// ─── STATE ──────────────────────────────────────
let state = {
  projects: JSON.parse(localStorage.getItem('ss_projects') || '[]'),
  apiKey: localStorage.getItem('ss_apikey') || '',
  unsplashKey: localStorage.getItem('ss_unsplash') || '',
  assets: JSON.parse(localStorage.getItem('ss_assets') || '[]'),
  brand: JSON.parse(localStorage.getItem('ss_brand') || JSON.stringify({
    textColor: '#ffffff',
    overlayColor: '#000000',
    accentColor: '#e8c547',
    overlayOpacity: 70,
  })),
  current: null,
  activeSlideIndex: 0,
  slideCount: 4,
};

// ─── INIT ────────────────────────────────────────
(function init() {
  updateApiStatus();
  refreshDashboard();
  if (state.apiKey) document.getElementById('apiKeyInput').value = state.apiKey;
  if (state.unsplashKey) document.getElementById('unsplashKeyInput').value = state.unsplashKey;
  renderAssets();
  loadBrandSettingsUI();
  updateBrandPreview();
})();

// ─── NAVIGATION ──────────────────────────────────
function showPage(name, el) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  if (el) el.classList.add('active');
}

// ─── DASHBOARD ───────────────────────────────────
function refreshDashboard() {
  const projects = state.projects;
  document.getElementById('statTotal').textContent = projects.length;
  document.getElementById('statDraft').textContent = projects.filter(p => p.status === 'draft').length;
  document.getElementById('statReady').textContent = projects.filter(p => p.status === 'ready').length;
  document.getElementById('projectCount').textContent = projects.length + ' project' + (projects.length !== 1 ? 's' : '');

  const grid = document.getElementById('projectsGrid');
  if (projects.length === 0) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-icon">✦</div><p>No carousels yet.</p><button class="btn-primary" onclick="startNewCarousel()">Create your first</button></div>`;
    return;
  }
  grid.innerHTML = projects.slice().reverse().map((p, i) => {
    const idx = projects.length - 1 - i;
    const thumb = p.slides[0]?.image
      ? `<img src="${p.slides[0].image}" />`
      : `<span style="font-size:28px">${getTopicEmoji(p.topic)}</span>`;
    return `
      <div class="project-card" onclick="openProject(${idx})">
        <div class="project-thumb">${thumb}</div>
        <div class="project-info">
          <div class="project-title">${escHtml(p.slides[0]?.text || p.topic)}</div>
          <div class="project-meta">${p.slides.length} slides · ${timeAgo(p.created)}</div>
        </div>
        <div class="project-footer">
          <span class="status-badge ${p.status}">${p.status.toUpperCase()}</span>
          <button class="btn-ghost small" onclick="event.stopPropagation();openProject(${idx})">Open →</button>
        </div>
      </div>`;
  }).join('');
}

function openProject(idx) {
  state.current = JSON.parse(JSON.stringify(state.projects[idx]));
  state.currentProjectIndex = idx;
  state.activeSlideIndex = 0;
  showPage('studio', document.querySelector('[data-page=studio]'));
  showBuilderStep();
}

// ─── NEW CAROUSEL FLOW ───────────────────────────
function startNewCarousel() {
  state.current = null;
  state.activeSlideIndex = 0;
  showPage('studio', document.querySelector('[data-page=studio]'));
  showStep('topic');
  document.getElementById('topicInput').value = '';
}

function showStep(name) {
  document.querySelectorAll('.studio-step').forEach(s => s.classList.add('hidden'));
  document.getElementById('step-' + name).classList.remove('hidden');
}

let slideCount = 4;
function adjustSlides(d) {
  slideCount = Math.max(1, Math.min(10, slideCount + d));
  document.getElementById('slideCountDisplay').textContent = slideCount;
}

// ─── RESEARCH ────────────────────────────────────
async function startResearch() {
  const topic = document.getElementById('topicInput').value.trim();
  if (!topic) { alert('Please enter a topic first.'); return; }
  if (!state.apiKey) {
    alert('Please add your OpenAI API key in Settings first.');
    showPage('settings', document.querySelector('[data-page=settings]'));
    return;
  }

  showStep('research');

  const steps = [
    'Analyzing your topic',
    'Researching background & context',
    'Finding key facts and narrative hooks',
    'Structuring the story arc',
    'Drafting the research report',
  ];
  const stepsEl = document.getElementById('researchSteps');
  stepsEl.innerHTML = steps.map((s, i) => `
    <div class="research-step" id="rstep-${i}">
      <div class="step-dot"></div><span>${s}</span>
    </div>`).join('');

  // Animate steps while we wait for API
  let stepIdx = 0;
  const stepTimer = setInterval(() => {
    if (stepIdx > 0) {
      const prev = document.getElementById('rstep-' + (stepIdx - 1));
      if (prev) prev.classList.add('done');
    }
    const cur = document.getElementById('rstep-' + stepIdx);
    if (cur) cur.classList.add('active');
    stepIdx++;
    if (stepIdx >= steps.length) clearInterval(stepTimer);
  }, 900);

  const style = document.getElementById('styleSelect').value;
  const prompt = buildResearchPrompt(topic, style);

  try {
    const report = await callOpenAI(prompt, 1800);
    clearInterval(stepTimer);
    // Mark all done
    steps.forEach((_, i) => {
      const el = document.getElementById('rstep-' + i);
      if (el) { el.classList.remove('active'); el.classList.add('done'); }
    });
    await sleep(600);
    showReportStep(topic, report, style);
  } catch (err) {
    clearInterval(stepTimer);
    alert('API Error: ' + err.message);
    showStep('topic');
  }
}

function buildResearchPrompt(topic, style) {
  const styleGuide = {
    editorial: 'journalistic and authoritative, third-person perspective',
    storytelling: 'narrative and personal, drawing the reader in',
    educational: 'clear and informative, accessible to all readers',
    hype: 'energetic and punchy, high-impact language',
  }[style] || 'editorial';

  return `You are a research writer for an Instagram content creator. 
The creator wants a research report on: "${topic}".
Writing style: ${styleGuide}.

Write a concise research report (4-6 short paragraphs) covering:
1. Background and context
2. The most compelling facts and story angles
3. Why this matters / cultural significance
4. Key moments or people involved

Keep it factual, engaging, and suitable for turning into Instagram carousel slides.
Do NOT use markdown headers. Just write flowing paragraphs.`;
}

function showReportStep(topic, report, style) {
  const card = document.getElementById('reportCard');
  card.innerHTML = `
    <h3>Research Report — ${escHtml(topic)}</h3>
    ${report.split('\n\n').filter(Boolean).map(p => `<p>${escHtml(p.trim())}</p>`).join('')}
  `;
  // Store for slide generation
  card.dataset.topic = topic;
  card.dataset.report = report;
  card.dataset.style = style;
  showStep('report');
}

// ─── APPROVE REPORT → GENERATE SLIDES ───────────
async function approveReport() {
  const card = document.getElementById('reportCard');
  const topic = card.dataset.topic;
  const report = card.dataset.report;
  const style = card.dataset.style || 'editorial';

  // Show brief loading
  showStep('research');
  document.getElementById('researchSteps').innerHTML = `
    <div class="research-step active"><div class="step-dot"></div><span>Generating slides from report…</span></div>`;

  try {
    const slidesJson = await generateSlides(topic, report, style, slideCount);
    const slides = JSON.parse(slidesJson);

    state.current = {
      id: Date.now(),
      topic,
      slides: slides.map(s => ({ ...s, image: null })),
      status: 'draft',
      created: Date.now(),
    };
    state.activeSlideIndex = 0;
    showBuilderStep();
  } catch (err) {
    alert('Slide generation error: ' + err.message);
    showStep('report');
  }
}

async function generateSlides(topic, report, style, count) {
  const styleGuide = {
    editorial: 'journalistic, authoritative, third-person',
    storytelling: 'narrative, personal, draws the reader in',
    educational: 'clear, simple, informative',
    hype: 'punchy, energetic, short sharp sentences',
  }[style] || 'editorial';

  const prompt = `You are writing Instagram carousel slide copy for a story about: "${topic}".

Style: ${styleGuide}

Based on this research report:
---
${report}
---

Create exactly ${count + 1} slides (1 hook + ${count} body slides) in this JSON format:
[
  {
    "type": "hook",
    "text": "A compelling 2-3 line headline that stops the scroll. Max 90 characters."
  },
  {
    "type": "body",
    "text": "One paragraph, 2-3 sentences max, 32px font feel. Under 160 characters."
  }
  ... (${count} body slides total)
]

RULES:
- Hook: punchy headline, title case, 60-90 chars, no period at end
- Body slides: one clear idea each, flowing prose, under 160 chars each
- DO NOT number the slides
- Return ONLY valid JSON array, no markdown fences`;

  const raw = await callOpenAI(prompt, 1000);
  // Strip markdown fences if present
  const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  return cleaned;
}

// ─── BUILDER ─────────────────────────────────────
function showBuilderStep() {
  showStep('builder');
  renderSlideList();
  selectSlide(0);
}

function renderSlideList() {
  const list = document.getElementById('slideList');
  const slides = state.current.slides;
  list.innerHTML = slides.map((s, i) => `
    <div class="slide-list-item ${i === state.activeSlideIndex ? 'active' : ''}" onclick="selectSlide(${i})">
      <div class="sli-type">${i === 0 ? 'Hook' : 'Body ' + i}</div>
      <div class="sli-text">${escHtml(s.text || '—')}</div>
    </div>`).join('');
}

function selectSlide(idx) {
  state.activeSlideIndex = idx;
  renderSlideList();
  renderCanvas();
  renderEditor();
}

function renderCanvas() {
  const slide = state.current.slides[state.activeSlideIndex];
  const isHook = slide.type === 'hook';
  const canvas = document.getElementById('activeSlideCanvas');
  const b = state.brand;

  canvas.className = 'slide-canvas' + (slide.image ? '' : ' no-image');
  document.getElementById('canvasTitle').textContent =
    `SLIDE ${state.activeSlideIndex + 1} — ${isHook ? 'HOOK' : 'BODY'}`;

  const overlayRgb = hexToRgb(b.overlayColor || '#000000');
  const overlayAlpha = (b.overlayOpacity ?? 70) / 100;

  let bgHtml = slide.image
    ? `<img class="slide-bg-img" src="${slide.image}">
       <div class="slide-overlay" style="background:linear-gradient(to top,rgba(${overlayRgb},${overlayAlpha}) 40%,rgba(${overlayRgb},${Math.max(0,overlayAlpha-0.5)}) 100%)"></div>`
    : `<div class="slide-placeholder-bg"></div>`;

  const textClass = isHook ? 'slide-text-hook' : 'slide-text-body';
  canvas.innerHTML = `
    ${bgHtml}
    <div class="${textClass}" style="color:${b.textColor || '#ffffff'}">${escHtml(slide.text || '')}</div>
  `;
}

function hexToRgb(hex) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const bl = parseInt(hex.slice(5,7),16);
  return `${r},${g},${bl}`;
}

function renderEditor() {
  const slide = state.current.slides[state.activeSlideIndex];
  const isHook = slide.type === 'hook';

  document.getElementById('editorSlideLabel').textContent = `SLIDE ${state.activeSlideIndex + 1}`;
  document.getElementById('editorTypeBadge').textContent = isHook ? 'HOOK' : 'BODY';
  document.getElementById('editorTextLabel').textContent = isHook ? 'Headline' : 'Paragraph';

  const ta = document.getElementById('editorTextarea');
  ta.value = slide.text || '';
  document.getElementById('charCount').textContent = ta.value.length + ' chars';

  // Image preview
  const previewBox = document.getElementById('imagePreviewBox');
  const previewThumb = document.getElementById('imagePreviewThumb');
  if (slide.image) {
    previewBox.style.display = 'block';
    previewThumb.src = slide.image;
    document.getElementById('dropZone').style.display = 'none';
  } else {
    previewBox.style.display = 'none';
    document.getElementById('dropZone').style.display = 'block';
  }
}

function syncSlideText(val) {
  state.current.slides[state.activeSlideIndex].text = val;
  document.getElementById('charCount').textContent = val.length + ' chars';
  renderCanvas();
  renderSlideList();
}

function handleDrop(event) {
  event.preventDefault();
  document.getElementById('dropZone').classList.remove('drag-over');
  const file = event.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) loadImageToSlide(file);
}

function handleFileInput(input) {
  if (input.files[0]) loadImageToSlide(input.files[0]);
  input.value = '';
}

function loadImageToSlide(file) {
  const reader = new FileReader();
  reader.onload = e => {
    state.current.slides[state.activeSlideIndex].image = e.target.result;
    renderCanvas();
    renderEditor();
    // Also save to assets
    addToAssets(e.target.result, file.name);
  };
  reader.readAsDataURL(file);
}

function removeImage() {
  state.current.slides[state.activeSlideIndex].image = null;
  renderCanvas();
  renderEditor();
}

function addBodySlide() {
  if (!state.current) return;
  state.current.slides.push({ type: 'body', text: '', image: null });
  renderSlideList();
  selectSlide(state.current.slides.length - 1);
}

function deleteCurrentSlide() {
  if (!state.current || state.current.slides.length <= 1) return;
  if (state.activeSlideIndex === 0) {
    alert('Cannot delete the hook slide.');
    return;
  }
  state.current.slides.splice(state.activeSlideIndex, 1);
  state.activeSlideIndex = Math.max(0, state.activeSlideIndex - 1);
  renderSlideList();
  selectSlide(state.activeSlideIndex);
}

// ─── EXPORT ──────────────────────────────────────
async function exportSlides() {
  if (!state.current) return;

  // Save project first
  saveCurrentProject('ready');

  const overlay = document.getElementById('exportOverlay');
  overlay.classList.remove('hidden');

  try {
    const { default: html2canvas } = await import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.esm.js').catch(() => ({ default: null }));

    if (!html2canvas) {
      // Fallback: save as simple text export
      fallbackExport();
      overlay.classList.add('hidden');
      return;
    }

    const slides = state.current.slides;
    for (let i = 0; i < slides.length; i++) {
      document.getElementById('exportProgress').textContent = `Rendering slide ${i + 1} of ${slides.length}…`;
      selectSlide(i);
      await sleep(200);

      const canvas = document.getElementById('activeSlideCanvas');
      const c = await html2canvas(canvas, { scale: 1, useCORS: true, allowTaint: true });
      const link = document.createElement('a');
      link.download = `slide_${String(i + 1).padStart(2, '0')}.png`;
      link.href = c.toDataURL('image/png');
      link.click();
      await sleep(300);
    }
  } catch (err) {
    console.error(err);
    fallbackExport();
  }

  overlay.classList.add('hidden');
  alert('✓ Export complete!');
}

function fallbackExport() {
  // Build a data blob with slide texts
  const slides = state.current.slides;
  const text = slides.map((s, i) =>
    `--- SLIDE ${i + 1} (${s.type.toUpperCase()}) ---\n${s.text}\n`
  ).join('\n');
  const blob = new Blob([text], { type: 'text/plain' });
  const link = document.createElement('a');
  link.download = 'carousel_copy.txt';
  link.href = URL.createObjectURL(blob);
  link.click();
}

function saveCurrentProject(status) {
  if (!state.current) return;
  state.current.status = status || state.current.status;
  const existing = state.currentProjectIndex != null ? state.currentProjectIndex : -1;
  if (existing >= 0) {
    state.projects[existing] = state.current;
  } else {
    state.projects.push(state.current);
    state.currentProjectIndex = state.projects.length - 1;
  }
  localStorage.setItem('ss_projects', JSON.stringify(state.projects));
  refreshDashboard();
}

// ─── ASSETS ──────────────────────────────────────
function addToAssets(dataUrl, name) {
  const exists = state.assets.find(a => a.name === name);
  if (!exists) {
    state.assets.push({ id: Date.now(), dataUrl, name });
    localStorage.setItem('ss_assets', JSON.stringify(state.assets));
    renderAssets();
  }
}

function renderAssets() {
  const grid = document.getElementById('assetsGrid');
  if (!grid) return;
  if (state.assets.length === 0) {
    grid.innerHTML = '<p style="color:var(--muted);font-size:13px">No assets yet. Upload images to get started.</p>';
    return;
  }
  grid.innerHTML = state.assets.map(a => `
    <div class="asset-item">
      <img src="${a.dataUrl}" alt="${escHtml(a.name)}" />
      <div class="asset-use-btn" onclick="useAssetOnSlide('${a.id}')">Use in Slide</div>
    </div>`).join('');
}

function useAssetOnSlide(id) {
  if (!state.current) {
    alert('Open a carousel in the Studio first.');
    return;
  }
  const asset = state.assets.find(a => String(a.id) === String(id));
  if (!asset) return;
  state.current.slides[state.activeSlideIndex].image = asset.dataUrl;
  renderCanvas();
  renderEditor();
  showPage('studio', document.querySelector('[data-page=studio]'));
}

function uploadAssets(input) {
  Array.from(input.files).forEach(file => {
    const reader = new FileReader();
    reader.onload = e => addToAssets(e.target.result, file.name);
    reader.readAsDataURL(file);
  });
  input.value = '';
}

function handleAssetDrop(event) {
  event.preventDefault();
  document.getElementById('assetDropArea').classList.remove('drag-over');
  Array.from(event.dataTransfer.files)
    .filter(f => f.type.startsWith('image/'))
    .forEach(file => {
      const reader = new FileReader();
      reader.onload = e => addToAssets(e.target.result, file.name);
      reader.readAsDataURL(file);
    });
}

// ─── SETTINGS ────────────────────────────────────
function saveApiKey() {
  const key = document.getElementById('apiKeyInput').value.trim();
  state.apiKey = key;
  localStorage.setItem('ss_apikey', key);
  updateApiStatus();
  const status = document.getElementById('apiKeyStatus');
  if (key.startsWith('sk-')) {
    status.textContent = '✓ API key saved';
    status.className = 'api-key-status ok';
  } else if (!key) {
    status.textContent = 'API key cleared';
    status.className = 'api-key-status';
  } else {
    status.textContent = '⚠ Key format looks unusual — double-check it';
    status.className = 'api-key-status err';
  }
}

function updateApiStatus() {
  const dot = document.getElementById('apiDot');
  const label = document.getElementById('apiLabel');
  if (state.apiKey && state.apiKey.startsWith('sk-')) {
    dot.className = 'dot connected';
    label.textContent = 'API Connected';
  } else {
    dot.className = 'dot';
    label.textContent = 'API Key';
  }
}

// ─── OPENAI API CALL ─────────────────────────────
async function callOpenAI(prompt, maxTokens = 1000) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + state.apiKey,
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: maxTokens,
      temperature: 0.7,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `HTTP ${res.status}`);
  }
  const data = await res.json();
  return data.choices[0].message.content.trim();
}

// ─── HELPERS ─────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}

function getTopicEmoji(topic = '') {
  const t = topic.toLowerCase();
  if (t.includes('music') || t.includes('hip hop') || t.includes('dj')) return '🎵';
  if (t.includes('tech') || t.includes('ai') || t.includes('code')) return '💻';
  if (t.includes('food') || t.includes('cook')) return '🍜';
  if (t.includes('sport') || t.includes('football')) return '⚽';
  if (t.includes('film') || t.includes('movie')) return '🎬';
  return '✦';
}

// ─── BRAND SETTINGS ──────────────────────────────
function loadBrandSettingsUI() {
  const b = state.brand;
  const tc = document.getElementById('brandTextColor');
  const oc = document.getElementById('brandOverlayColor');
  const ac = document.getElementById('brandAccentColor');
  const op = document.getElementById('brandOverlayOpacity');
  if (tc) tc.value = b.textColor || '#ffffff';
  if (oc) oc.value = b.overlayColor || '#000000';
  if (ac) ac.value = b.accentColor || '#e8c547';
  if (op) op.value = b.overlayOpacity ?? 70;
}

function updateBrandPreview() {
  const overlayColor = document.getElementById('brandOverlayColor')?.value || '#000000';
  const textColor    = document.getElementById('brandTextColor')?.value || '#ffffff';
  const opacity      = (document.getElementById('brandOverlayOpacity')?.value ?? 70) / 100;
  const preview      = document.getElementById('brandPreview');
  const previewText  = document.getElementById('brandPreviewText');
  if (!preview) return;
  const rgb = hexToRgb(overlayColor);
  preview.style.background = `linear-gradient(135deg, rgba(${rgb},${opacity}) 0%, rgba(${rgb},${Math.max(0,opacity-0.3)}) 100%), #1a1a2e`;
  if (previewText) previewText.style.color = textColor;
}

function saveBrandSettings() {
  state.brand = {
    textColor:      document.getElementById('brandTextColor').value,
    overlayColor:   document.getElementById('brandOverlayColor').value,
    accentColor:    document.getElementById('brandAccentColor').value,
    overlayOpacity: parseInt(document.getElementById('brandOverlayOpacity').value),
  };
  localStorage.setItem('ss_brand', JSON.stringify(state.brand));
  // Re-render canvas if open
  if (state.current) renderCanvas();
  const btn = event.target;
  const orig = btn.textContent;
  btn.textContent = '✓ Saved!';
  setTimeout(() => { btn.textContent = orig; }, 1500);
}

// ─── UNSPLASH PHOTO SEARCH ───────────────────────
function saveUnsplashKey() {
  const key = document.getElementById('unsplashKeyInput').value.trim();
  state.unsplashKey = key;
  localStorage.setItem('ss_unsplash', key);
  const status = document.getElementById('unsplashKeyStatus');
  if (key) {
    status.textContent = '✓ Unsplash key saved';
    status.className = 'api-key-status ok';
  } else {
    status.textContent = 'Key cleared';
    status.className = 'api-key-status';
  }
}

async function searchPhotos() {
  const query = document.getElementById('photoSearchInput').value.trim();
  if (!query) { alert('Enter a search term first.'); return; }
  if (!state.unsplashKey) {
    alert('Add your Unsplash Access Key in Settings first (it\'s free!).');
    showPage('settings', document.querySelector('[data-page=settings]'));
    return;
  }

  const grid = document.getElementById('photoGrid');
  grid.innerHTML = '<p style="color:var(--muted);font-size:13px">Searching…</p>';

  try {
    const res = await fetch(
      `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=20&orientation=portrait`,
      { headers: { Authorization: `Client-ID ${state.unsplashKey}` } }
    );
    if (!res.ok) throw new Error(`Unsplash error ${res.status}`);
    const data = await res.json();
    if (!data.results.length) {
      grid.innerHTML = '<p style="color:var(--muted);font-size:13px">No photos found. Try a different search.</p>';
      return;
    }
    grid.innerHTML = data.results.map(photo => `
      <div class="photo-item" onclick="useUnsplashPhoto('${photo.urls.regular}','${photo.user.name}')">
        <img src="${photo.urls.small}" alt="${escHtml(photo.alt_description || query)}" loading="lazy">
        <div class="photo-use-btn">Use in Slide</div>
      </div>`).join('');
  } catch (err) {
    grid.innerHTML = `<p style="color:var(--danger);font-size:13px">Error: ${err.message}</p>`;
  }
}

function useUnsplashPhoto(url, credit) {
  if (!state.current) {
    alert('Open a carousel in Studio first, then pick a photo.');
    return;
  }
  // Download as data URL via fetch + blob
  fetch(url)
    .then(r => r.blob())
    .then(blob => {
      const reader = new FileReader();
      reader.onload = e => {
        state.current.slides[state.activeSlideIndex].image = e.target.result;
        addToAssets(e.target.result, `unsplash-${Date.now()}.jpg`);
        renderCanvas();
        renderEditor();
        showPage('studio', document.querySelector('[data-page=studio]'));
      };
      reader.readAsDataURL(blob);
    })
    .catch(() => {
      // CORS fallback: use URL directly
      state.current.slides[state.activeSlideIndex].image = url;
      renderCanvas();
      renderEditor();
      showPage('studio', document.querySelector('[data-page=studio]'));
    });
}

// ─── ASSET TAB SWITCH ────────────────────────────
function switchAssetTab(tab) {
  document.getElementById('panelSearch').style.display  = tab === 'search'  ? '' : 'none';
  document.getElementById('panelUploads').style.display = tab === 'uploads' ? '' : 'none';
  document.getElementById('tabSearch').classList.toggle('active',  tab === 'search');
  document.getElementById('tabUploads').classList.toggle('active', tab === 'uploads');
}

// ─── INSTAGRAM HELPER ────────────────────────────
async function generateIgCaption() {
  if (!state.current) { alert('Open a carousel first.'); return; }
  if (!state.apiKey)  { alert('Add your OpenAI API key in Settings.'); return; }

  const box = document.getElementById('igCaptionBox');
  box.value = 'Generating…';

  const topic  = state.current.topic || '';
  const hook   = state.current.slides[0]?.text || '';
  const bodies = state.current.slides.slice(1).map(s => s.text).join(' ');

  const prompt = `Write an Instagram caption for a carousel post.
Topic: ${topic}
Hook slide: ${hook}
Body: ${bodies}

Rules:
- 3-5 punchy sentences max
- End with a question to drive comments
- Add 5-8 relevant hashtags on a new line
- No generic filler phrases
- Tone: engaging, authentic`;

  try {
    const caption = await callOpenAI(prompt, 300);
    box.value = caption;
    renderIgFileList();
  } catch (err) {
    box.value = '';
    alert('Error: ' + err.message);
  }
}

function renderIgFileList() {
  const list = document.getElementById('igFileList');
  if (!state.current) { list.innerHTML = ''; return; }
  list.innerHTML = state.current.slides.map((s, i) =>
    `<div class="ig-file-row">
      <span class="ig-file-check">✓</span>
      <span>slide_${String(i+1).padStart(2,'0')}.png</span>
      <span style="color:var(--muted2)">${s.type.toUpperCase()}</span>
    </div>`
  ).join('');
}

function copyIgCaption() {
  const text = document.getElementById('igCaptionBox').value;
  if (!text) { alert('Generate a caption first.'); return; }
  navigator.clipboard.writeText(text).then(() => {
    const btn = event.target;
    const orig = btn.textContent;
    btn.textContent = '✓ Copied!';
    setTimeout(() => { btn.textContent = orig; }, 1500);
  });
}

function openInstagram() {
  window.open('https://www.instagram.com/', '_blank');
}

