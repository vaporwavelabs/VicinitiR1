# Ridanza speech service.
#
# GET /api/tts?v=<voice>&t=<text>   ->   audio/wav (22.05 kHz, 16-bit, mono)
#
# Says any short line in one of the app's own voices, using the same Piper voice models the recordings were made with:
#   G-Thang            en_US-norman-medium            norman
#   Gen Z              en_US-kusal-medium             kusal
#   Standard English   en_US-lessac-medium            lessac
#   Standard Filipino  id_ID-news_tts-medium          newstts
#   Standard Español   es_ES-sharvard-medium, #0      sharvard
# The app uses it for every line a voice has no recording of (street names, rider names, numbers), so a rider hears ONE
# voice and never the phone's own. See js/piper.js.
#
# - Five models do not fit in one function (250 MB), so there are three: /api/tts (norman, kusal, models in api/_tts/),
#   /api/tts2 (lessac, newstts, api/_tts2/) and /api/tts3 (sharvard, api/_tts3/). tts2.py and tts3.py run this same file;
#   vercel.json keeps the other functions' models out of each one. A function only answers for the models it carries.
# - The text-to-sound tables (espeak-ng-data: English, Spanish, Indonesian) are shared, in api/_tts/.
# - Answers are cacheable for good (the same voice and text always give the same line), so the CDN and the phone keep them.
# - Only short plain text is accepted. Nothing is stored or logged.
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import array
import math
import os
import re
import struct
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('VICINITI_TTS_DIR') or HERE          # the folder that holds _tts/, _tts2/ and _tts3/
DATA = os.path.join(ROOT, '_tts', 'espeak-ng-data')
MAX_CHARS = 160

# dir: the folder its model is in; sid: which speaker of a model that has several
# rms: loudness the line is brought to (matches that voice's recordings); peak: ceiling; presence: the pack's gentle 2.8 kHz lift
VOICES = {
    'norman': {'dir': '_tts', 'model': 'norman.onnx', 'tokens': 'norman.tokens.txt', 'rms_db': -16.5, 'peak_db': -1.5, 'presence_db': 3.0},
    'kusal': {'dir': '_tts', 'model': 'kusal.onnx', 'tokens': 'kusal.tokens.txt', 'rms_db': -17.5, 'peak_db': -0.5, 'presence_db': 0.0},
    'lessac': {'dir': '_tts2', 'model': 'lessac.onnx', 'tokens': 'lessac.tokens.txt', 'rms_db': -14.5, 'peak_db': -0.4, 'presence_db': 0.0},
    'newstts': {'dir': '_tts2', 'model': 'newstts.onnx', 'tokens': 'newstts.tokens.txt', 'rms_db': -14.0, 'peak_db': -0.4, 'presence_db': 0.0},
    # the three English female voices riders can pick (Settings › VOICE): Carrie (American), Luanne (Scottish), Yelena (British)
    'carrie': {'dir': '_tts3', 'model': 'carrie.onnx', 'tokens': 'carrie.tokens.txt', 'rms_db': -15.0, 'peak_db': -0.4, 'presence_db': 0.0},
    'luanne': {'dir': '_tts4', 'model': 'luanne.onnx', 'tokens': 'luanne.tokens.txt', 'rms_db': -15.0, 'peak_db': -0.4, 'presence_db': 0.0},
    'yelena': {'dir': '_tts4', 'model': 'yelena.onnx', 'tokens': 'yelena.tokens.txt', 'rms_db': -15.0, 'peak_db': -0.4, 'presence_db': 1.5},
    'ryan': {'dir': '_tts5', 'model': 'ryan.onnx', 'tokens': 'ryan.tokens.txt', 'rms_db': -15.0, 'peak_db': -0.4, 'presence_db': 1.5},   # Pathfinder
    'sharvard': {'dir': '_tts3', 'model': 'sharvard.onnx', 'tokens': 'sharvard.tokens.txt', 'sid': 0, 'rms_db': -15.2, 'peak_db': -0.4, 'presence_db': 0.0},
}


def here(name):
    """Is this voice's model in this function?"""
    v = VOICES.get(name)
    return bool(v) and os.path.exists(os.path.join(ROOT, v['dir'], v['model']))

_lock = threading.Lock()
_engines = {}

# RATE LIMIT: at most 60 new lines a minute from one address (a ride needs a handful; lines already made come from the
# CDN and never reach this function). Kept in memory, so it is per running copy of the function: a brake, not a wall.
_hits = {}
_hits_lock = threading.Lock()
RATE_MAX, RATE_WINDOW = 60, 60.0


def allow(ip):
    import time
    now = time.time()
    with _hits_lock:
        if len(_hits) > 5000:
            _hits.clear()
        q = [t for t in _hits.get(ip, []) if now - t < RATE_WINDOW]
        if len(q) >= RATE_MAX:
            _hits[ip] = q
            return False
        q.append(now)
        _hits[ip] = q
        return True


def engine(name):
    with _lock:
        if name not in _engines:
            import sherpa_onnx  # imported late: only when a line is actually made
            v = VOICES[name]
            cfg = sherpa_onnx.OfflineTtsConfig(
                model=sherpa_onnx.OfflineTtsModelConfig(
                    vits=sherpa_onnx.OfflineTtsVitsModelConfig(
                        model=os.path.join(ROOT, v['dir'], v['model']), lexicon='', tokens=os.path.join(ROOT, v['dir'], v['tokens']),
                        data_dir=DATA),
                    num_threads=1, provider='cpu'),
                max_num_sentences=2)
            _engines[name] = sherpa_onnx.OfflineTts(cfg)
        return _engines[name]


_BAD = re.compile(r"[^\w .,!?'’:;()\-/&%#+]", re.UNICODE)


def tidy(text):
    """Short plain text only: letters, digits and everyday punctuation."""
    t = re.sub(r'\s+', ' ', text or '').strip()
    t = _BAD.sub(' ', t.replace('_', ' '))
    return re.sub(r'\s+', ' ', t).strip()[:MAX_CHARS]


def biquad(x, b0, b1, b2, a1, a2):
    y = [0.0] * len(x)
    x1 = x2 = y1 = y2 = 0.0
    for i, s in enumerate(x):
        o = b0 * s + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1, y2, y1 = x1, s, y1, o
        y[i] = o
    return y


def highpass(x, sr, f=80.0, q=0.707):
    w = 2 * math.pi * f / sr
    al, c = math.sin(w) / (2 * q), math.cos(w)
    a0 = 1 + al
    return biquad(x, (1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, -2 * c / a0, (1 - al) / a0)


def peaking(x, sr, f, gain_db, q=1.2):
    a = 10 ** (gain_db / 40.0)
    w = 2 * math.pi * f / sr
    al, c = math.sin(w) / (2 * q), math.cos(w)
    a0 = 1 + al / a
    return biquad(x, (1 + al * a) / a0, -2 * c / a0, (1 - al * a) / a0, -2 * c / a0, (1 - al / a) / a0)


def finish(samples, sr, v):
    """Rumble out, the pack's presence lift, level matched to the recorded clips, peaks held under the ceiling."""
    x = highpass(list(samples), sr)
    if v['presence_db']:
        x = peaking(x, sr, 2800.0, v['presence_db'])
    # level from the voiced parts only (pauses would drag the average down)
    loud = [s * s for s in x if abs(s) > 0.01]
    rms = math.sqrt(sum(loud) / len(loud)) if loud else 0.0
    g = (10 ** (v['rms_db'] / 20.0)) / rms if rms > 1e-6 else 1.0
    ceil = 10 ** (v['peak_db'] / 20.0)
    pk = max((abs(s) for s in x), default=0.0) * g
    if pk > ceil:
        # a few peaks over the ceiling are rounded off; if the whole line is hot, bring it down instead
        g *= min(1.0, (ceil * 1.6) / pk)
    out = array.array('h')
    for s in x:
        s *= g
        if abs(s) > ceil * 0.8:  # soft knee into the ceiling
            k = ceil * 0.8
            s = math.copysign(k + (ceil - k) * math.tanh((abs(s) - k) / (ceil - k)), s)
        out.append(int(max(-1.0, min(1.0, s)) * 32767))
    # a short breath of silence either end so lines do not butt against each other
    pad = array.array('h', [0] * int(sr * 0.06))
    return pad + out + pad


def wav(pcm, sr):
    data = pcm.tobytes()
    return b'RIFF' + struct.pack('<I', 36 + len(data)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, sr, sr * 2, 2, 16) + b'data' + struct.pack('<I', len(data)) + data


def speak(name, text):
    audio = engine(name).generate(text, sid=VOICES[name].get('sid', 0), speed=1.0)
    if not len(audio.samples):
        raise ValueError('nothing to say')
    return wav(finish(audio.samples, audio.sample_rate, VOICES[name]), audio.sample_rate)


class handler(BaseHTTPRequestHandler):
    def _send(self, code, body, ctype='text/plain; charset=utf-8', cache='no-store'):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', cache)
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        name = (q.get('v') or [''])[0]
        text = tidy((q.get('t') or [''])[0])
        if not here(name):
            return self._send(400, b'unknown voice')
        if not text or not re.search(r'\w', text, re.UNICODE):
            return self._send(400, b'no text')
        # only the app's own pages ask for lines (a browser says where a request came from)
        site = self.headers.get('Sec-Fetch-Site')
        if site and site not in ('same-origin', 'none'):
            return self._send(403, b'not from the app')
        # a page on another site says so in Origin / Referer too; and no one address may ask for more than a rider could use
        src = self.headers.get('Origin') or self.headers.get('Referer') or ''
        host = self.headers.get('X-Forwarded-Host') or self.headers.get('Host') or ''
        if src and host and urlparse(src).netloc and urlparse(src).netloc != host:
            return self._send(403, b'not from the app')
        if not allow((self.headers.get('X-Forwarded-For') or '').split(',')[0].strip() or 'unknown'):
            return self._send(429, b'slow down')
        try:
            body = speak(name, text)
        except Exception as e:  # the app falls back by itself; say why for the function log
            return self._send(500, ('could not make the line: ' + type(e).__name__).encode())
        # the same voice and text always give the same line: phones and the CDN may keep it for good
        self._send(200, body, 'audio/wav', 'public, max-age=31536000, s-maxage=31536000, immutable')

    def log_message(self, *a):  # nothing about what riders hear goes to the log
        pass
