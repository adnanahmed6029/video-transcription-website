import 'dotenv/config';
import express from 'express';
import { YoutubeTranscript } from 'youtube-transcript';
import { fileURLToPath } from 'url';
import path from 'path';

const app = express();
const PORT = process.env.PORT || 3001;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function formatTime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${String(h).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

function groupSegments(items, groupSecs = 25) {
  const segments = [];
  let segStart = 0, segText = '';
  for (const { offsetSec, text } of items) {
    if (!text.trim() || text === '\n') continue;
    if (!segText) {
      segStart = offsetSec;
      segText = text.trim();
    } else if (offsetSec - segStart >= groupSecs) {
      segments.push({ timestamp: formatTime(segStart), text: segText });
      segStart = offsetSec;
      segText = text.trim();
    } else {
      segText += ' ' + text.trim();
    }
  }
  if (segText) segments.push({ timestamp: formatTime(segStart), text: segText });
  return segments;
}

app.get('/api/transcript', async (req, res) => {
  const { videoId } = req.query;
  if (!videoId || typeof videoId !== 'string') {
    return res.status(400).json({ error: 'videoId is required' });
  }

  // Method 1: youtube-transcript package
  try {
    const raw = await YoutubeTranscript.fetchTranscript(videoId);
    if (!raw.length) throw new Error('Empty transcript');
    const items = raw.map(({ offset, text }) => ({ offsetSec: offset / 1000, text }));
    return res.json({ segments: groupSegments(items), method: 1 });
  } catch (err1) {
    // Method 2: YouTube Data API v3 caption list → timedtext endpoint
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: `Method 1 failed: ${err1.message}. Add YOUTUBE_API_KEY to .env to enable fallback.`,
      });
    }

    try {
      const listRes = await fetch(
        `https://www.googleapis.com/youtube/v3/captions?part=snippet&videoId=${videoId}&key=${apiKey}`
      );
      const listData = await listRes.json();
      if (listData.error) throw new Error(listData.error.message);
      if (!listData.items?.length) throw new Error('No captions found for this video.');

      const track =
        listData.items.find(t => t.snippet.language === 'en' && t.snippet.trackKind !== 'asr') ||
        listData.items.find(t => t.snippet.language === 'en') ||
        listData.items.find(t => t.snippet.language?.startsWith('en')) ||
        listData.items[0];

      const lang = track.snippet.language;
      const timedRes = await fetch(
        `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${lang}&fmt=json3`
      );
      if (!timedRes.ok) throw new Error('Failed to fetch caption data from timedtext API.');
      const timedData = await timedRes.json();

      const items = (timedData.events ?? [])
        .flatMap(ev => (ev.segs ?? []).map(seg => ({
          offsetSec: (ev.tStartMs ?? 0) / 1000,
          text: (seg.utf8 ?? '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'"),
        })));

      if (!items.length) throw new Error('Transcript is empty.');
      return res.json({ segments: groupSegments(items), method: 2 });
    } catch (err2) {
      return res.status(500).json({ error: err2.message });
    }
  }
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'dist/index.html')));
}

app.listen(PORT, () => console.log(`API server on :${PORT}`));
