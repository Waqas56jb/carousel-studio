const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const SETTINGS_FILE = path.join(__dirname, 'settings.json');

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── SETTINGS (OpenAI Key stored server-side) ──────────────
function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    }
  } catch (e) {}
  return { openaiKey: '', writingStyle: 'editorial, engaging, concise. Write like a music journalist for a premium Hip Hop blog.' };
}

function saveSettings(data) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2));
}

// GET settings (mask the key)
app.get('/api/settings', (req, res) => {
  const s = loadSettings();
  res.json({
    hasKey: !!s.openaiKey,
    keyPreview: s.openaiKey ? `sk-...${s.openaiKey.slice(-4)}` : '',
    writingStyle: s.writingStyle,
    model: s.model || 'gpt-4o'
  });
});

// SAVE settings
app.post('/api/settings', (req, res) => {
  const current = loadSettings();
  const { openaiKey, writingStyle, model } = req.body;
  const updated = {
    openaiKey: openaiKey !== undefined ? openaiKey : current.openaiKey,
    writingStyle: writingStyle !== undefined ? writingStyle : current.writingStyle,
    model: model !== undefined ? model : (current.model || 'gpt-4o')
  };
  saveSettings(updated);
  res.json({ success: true, keyPreview: updated.openaiKey ? `sk-...${updated.openaiKey.slice(-4)}` : '' });
});

// ── OPENAI PROXY ──────────────────────────────────────────
app.post('/api/generate', async (req, res) => {
  const settings = loadSettings();
  if (!settings.openaiKey) {
    return res.status(400).json({ error: 'No API key configured. Please go to Settings and add your OpenAI key.' });
  }

  const { brief } = req.body;
  if (!brief || !brief.trim()) {
    return res.status(400).json({ error: 'Story brief is required.' });
  }

  const model = settings.model || 'gpt-4o';
  const style = settings.writingStyle || 'editorial, engaging, concise';

  const systemPrompt = `You are an expert content writer for a premium Instagram carousel blog focused on Hip Hop culture, music, and history. Writing style: ${style}`;

  const userPrompt = `Create a carousel post for this story brief: "${brief}"

Return ONLY valid JSON — no markdown, no backticks, no extra text:
{
  "hook": "A punchy 2-3 line headline (max 90 chars). Can be a bold statement or question.",
  "body": [
    "Paragraph 1 (3-5 sentences, max 300 chars)",
    "Paragraph 2 (3-5 sentences, max 300 chars)",
    "Paragraph 3 (3-5 sentences, max 300 chars)",
    "Paragraph 4 (3-5 sentences, max 300 chars)",
    "Paragraph 5 (3-5 sentences, max 300 chars)"
  ]
}

Rules:
- Hook must be compelling and click-worthy
- Each body paragraph tells the next part of the story
- Keep the voice consistent with the writing style
- No emojis, no hashtags`;

  try {
    const fetch = (await import('node-fetch')).default;
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${settings.openaiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.82,
        max_tokens: 1200
      })
    });

    if (!response.ok) {
      const err = await response.json();
      return res.status(response.status).json({ error: err.error?.message || 'OpenAI API error' });
    }

    const data = await response.json();
    let content = data.choices[0].message.content.trim();
    content = content.replace(/```json|```/g, '').trim();

    const parsed = JSON.parse(content);
    res.json({ success: true, hook: parsed.hook, body: parsed.body, usage: data.usage });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Generation failed' });
  }
});

// ── RESEARCH + GENERATE (2-step deep mode) ─────────────────
app.post('/api/research', async (req, res) => {
  const settings = loadSettings();
  if (!settings.openaiKey) {
    return res.status(400).json({ error: 'No API key configured.' });
  }

  const { brief } = req.body;
  const model = settings.model || 'gpt-4o';
  const style = settings.writingStyle || 'editorial, engaging, concise';

  try {
    const fetch = (await import('node-fetch')).default;

    // Step 1: Research
    const researchRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${settings.openaiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You are a deep research assistant specializing in Hip Hop history, culture, music, and business.' },
          { role: 'user', content: `Write a detailed research report about: "${brief}". Cover key facts, timeline, cultural significance, lesser-known details, and interesting angles. Be thorough and factual. 400-600 words.` }
        ],
        temperature: 0.5,
        max_tokens: 900
      })
    });

    const researchData = await researchRes.json();
    const report = researchData.choices[0].message.content;

    // Step 2: Convert to carousel
    const carouselRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${settings.openaiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: `You are an expert Instagram carousel writer. Style: ${style}` },
          { role: 'user', content: `Based on this research report, create a carousel post.\n\nREPORT:\n${report}\n\nReturn ONLY valid JSON:\n{"hook":"compelling headline max 90 chars","body":["para1 max 300 chars","para2","para3","para4","para5"]}` }
        ],
        temperature: 0.8,
        max_tokens: 1000
      })
    });

    const carouselData = await carouselRes.json();
    let content = carouselData.choices[0].message.content.trim().replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(content);

    res.json({ success: true, report, hook: parsed.hook, body: parsed.body });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n🎵 Carousel Studio running at http://localhost:${PORT}\n`);
});