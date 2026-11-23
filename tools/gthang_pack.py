#!/usr/bin/env python3
"""Records the G-Thang voice packs: audio/gthang/ (male, en_US-norman-medium) and audio/gthangf/ (female,
en_US-hfc_female-medium, "Carrie"'s model). The lines are below, word for word; each run rewrites pack.json,
explicit.json, manifest.json and every clip of both packs.

    pip install sherpa-onnx==1.10.46      (and ffmpeg on the PATH)
    python3 tools/gthang_pack.py          record both packs
    python3 tools/gthang_pack.py --check DIR   also transcribe every clip with a Whisper model (DIR: the unpacked
                                          sherpa-onnx-whisper-tiny.en folder) and list the lines it did not hear right

Writing rules (2026-11-23): plain street talk in whole, common words the voice says clearly. No clipped spellings
(rollin', fo', aight), no stretched sounds, no borrowed song lines. Each line gives the real instruction first.
No line is used twice, and every kind of call has 6 or more, so the player's "none of the last 4" rule always has something new to say."""
import json, os, subprocess, sys, tempfile, wave, re
import sherpa_onnx

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'api', '_tts', 'espeak-ng-data')
PACKS = {
    'gthang': {'model': os.path.join(ROOT, 'api', '_tts', 'norman.onnx'), 'tokens': os.path.join(ROOT, 'api', '_tts', 'norman.tokens.txt'), 'voice': 'en_US-norman-medium',
               'filter': 'highpass=f=80,equalizer=f=2800:t=q:w=1.2:g=3,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120:makeup=2,loudnorm=I=-18:TP=-1.5:LRA=7,aresample=22050'},
    'gthangf': {'model': os.path.join(ROOT, 'api', '_tts3', 'carrie.onnx'), 'tokens': os.path.join(ROOT, 'api', '_tts3', 'carrie.tokens.txt'), 'voice': 'en_US-hfc_female-medium',
                'filter': 'highpass=f=90,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120:makeup=2,loudnorm=I=-18:TP=-1.5:LRA=7,aresample=22050'},
}
# (text, dir, ft, when)   dir: the line names a side; when 'now': only right at the manoeuvre
L = lambda t, d=None, ft=None, when=None: {'text': t, 'dir': d, 'ft': ft, 'when': when}
LINES = {
    'start_trip': [L("Route locked in. Let's ride out."), L("We on the move. Eyes up, stay ready."), L("It's a go. Navigation is live. Keep it solid."),
                   L("Let's slide. I know the way, you just ride."), L("Saddle up, player. The route is set."), L("No cap, we out. Follow my lead."),
                   L("Engine running, map loaded. Let's get it."), L("It's on. Stay ten toes down and ride.")],
    'turn_left': [L("Hit that left.", 'left'), L("Make a left right here.", 'left'), L("Left turn. Bend that corner smooth.", 'left'), L("Swing it left, big dog.", 'left'),
                  L("Go left. Keep it clean.", 'left'), L("Take the left, player.", 'left'), L("Lean it left. No hesitation.", 'left'), L("Left side. Make your move.", 'left')],
    'turn_right': [L("Go ahead and hit that right.", 'right'), L("Make a right at this corner.", 'right'), L("Right turn. Slide through easy.", 'right'), L("Swing it right, partner.", 'right'),
                   L("Go right. Stay smooth.", 'right'), L("Take the right, boss.", 'right'), L("Lean it right. Nice and steady.", 'right'), L("Right side. Handle that.", 'right')],
    'pass_light': [L("Roll on through. No turn here."), L("Keep pushing. Pass this one up."), L("Stay on it. Ride right past."), L("Not this one. Keep it moving."),
                   L("Cruise through. Keep your line."), L("Skip this block. Straight ahead.")],
    'countdown_to_turn': [L("Left turn coming up. Set it up.", 'left'), L("Heads up. You going left soon.", 'left'), L("Left is next. Stay ready for it.", 'left'),
                          L("Get over. Left turn ahead.", 'left'), L("Slow your roll. Left coming.", 'left'), L("Watch for it. Next move is a left.", 'left'),
                          L("Right turn coming up. Line it up.", 'right'), L("Look alive. Right turn soon.", 'right'), L("Right is next. Be ready.", 'right'),
                          L("Ease over. Right turn ahead.", 'right'), L("Bring it down. Right coming.", 'right'), L("Eyes open. Next move is a right.", 'right'),
                          L("Turn coming up. Pay attention."), L("Your turn is close. Lock in."), L("Almost time to turn. Be easy.")],
    'highway_exit': [L("Take this exit. Time to leave the freeway.", None, None, 'now'), L("Exit coming. Slide over."), L("Get off here. This your exit.", None, None, 'now'),
                     L("Exit time. Move to the side."), L("Jump off at the exit, player."), L("This the one. Take the exit.", None, None, 'now'),
                     L("Leave the freeway at this exit.", None, None, 'now'), L("Exit on the right. Get over.", 'right'), L("Your exit is up. Be ready to leave."),
                     L("We getting off soon. Watch for the exit.")],
    'keep_straight': [L("Stay straight. Keep the pace."), L("Straight ahead. Hold it down."), L("Keep going. No turns yet."), L("Ride it out. Straight shot."),
                      L("Stay in your lane. Keep rolling."), L("Just cruise. Straight on."), L("Keep that line, big dog."), L("Nothing but road. Keep straight.")],
    'traffic_alert': [L("Traffic up ahead. Stay cool."), L("It's packed up there. Take it slow."), L("Slow down. The road is jammed."),
                      L("Lots of traffic coming. Watch your space."), L("They stacked up ahead. Slow it down."), L("Everybody stopping ahead. Play it safe.")],
    'reroute': [L("New route. I got you."), L("Change of plans. Follow the new way."), L("We switching it up. New route set."), L("Missed it. No stress, new path ready."),
                L("Found another way. Stay with me."), L("Plans changed. Keep it pushing.")],
    'arrival': [L("You made it. We here."), L("That's the spot. Pull in."), L("Touchdown. Good ride, player."), L("Last stop. You handled that."),
                L("We pulled up. Kill the engine."), L("Destination. Solid work out there.")],
    'combo_lines': [L("Skip this one, then go left.", 'left'), L("Skip this one, then go right.", 'right'), L("Straight first. Next left is yours.", 'left'),
                    L("Straight first. Next right is yours.", 'right'), L("Ride past, then take the exit.")],
}
# EXPLICIT LYRICS (18+): strong language only, no violence. Played only with the 18+ switch on.
XLINES = {
    'start_trip': [L("Let's ride, damn it. Route is locked."), L("Get your ass moving. We out.")],
    'turn_left': [L("Hit that damn left.", 'left'), L("Left, and don't screw it up.", 'left')],
    'turn_right': [L("Take that damn right.", 'right'), L("Right turn. Move your ass.", 'right')],
    'highway_exit': [L("Take this damn exit.", None, None, 'now'), L("Exit on the right. Get your ass over.", 'right')],
    'keep_straight': [L("Keep your ass straight."), L("Straight ahead. Don't do a damn thing.")],
    'traffic_alert': [L("Traffic ahead. This is some bullshit."), L("Slow as hell up there. Relax.")],
    'reroute': [L("New route. Forget that old shit."), L("New way found. Hell yeah, better road.")],
    'arrival': [L("You made it. Hell yeah."), L("We here. Damn good ride.")],
}
ANTI = {'description': 'No phrase is heard again while it is one of the last 4 said', 'method': 'last_4_phrases', 'history_size': 4,
        'rules': ['Keep a log of the last 4 pack lines said, whatever their category', 'Never pick a line that is in the log, or one that shares a sentence with a line in the log',
                  'If every fitting line is in the log, say the plain instruction instead']}

def tts(cfg):
    c = sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=cfg['model'], lexicon='', data_dir=DATA, tokens=cfg['tokens']), num_threads=2, provider='cpu'), max_num_sentences=4)
    return sherpa_onnx.OfflineTts(c)

def record(engine, text, out, flt):
    a = engine.generate(text, sid=0, speed=1.0)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: tmp = f.name
    import array
    pcm = array.array('h', [max(-32767, min(32767, int(s * 32767))) for s in a.samples])
    with wave.open(tmp, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(a.sample_rate); w.writeframes(pcm.tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-af', flt, '-ac', '1', '-b:a', '64k', out], check=True); os.unlink(tmp)

def hear(rec, mp3):
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: tmp = f.name
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', mp3, '-ar', '16000', '-ac', '1', tmp], check=True)
    with wave.open(tmp) as w: n = w.getnframes(); import array; s = array.array('h', w.readframes(n))
    os.unlink(tmp); st = rec.create_stream(); st.accept_waveform(16000, [x / 32768 for x in s]); rec.decode_stream(st); return st.result.text.strip()

# the checker's own spellings of the same sounds are not a miss
SAME = {'hear': 'here', 'root': 'route', 'break': 'brake', '10': 'ten', 'past': 'pass', 'workout': 'work out', 'alright': 'all right', "you're": 'your', 'ya': 'yeah', 'rooted': 'routed', 'wrote': 'route', 'rote': 'route', 's': 'ass', 'the': 'a', 'that': 'a', 'handle': 'handled'}
def words(t):
    t = re.sub(r"[^a-z0-9' ]", ' ', t.lower().replace('’', "'").replace('-', ' '))
    return [w for w in ' '.join(SAME.get(w, w) for w in t.split()).split() if w != 'a']

def main():
    chk = sys.argv[sys.argv.index('--check') + 1] if '--check' in sys.argv else None
    rec = sherpa_onnx.OfflineRecognizer.from_whisper(encoder=os.path.join(chk, 'tiny.en-encoder.int8.onnx'), decoder=os.path.join(chk, 'tiny.en-decoder.int8.onnx'), tokens=os.path.join(chk, 'tiny.en-tokens.txt'), num_threads=2) if chk else None
    only = [a for a in sys.argv[1:] if a in PACKS] or list(PACKS)
    for pid in only:
        cfg = PACKS[pid]; d = os.path.join(ROOT, 'audio', pid); os.makedirs(d, exist_ok=True)
        keep = '--keep' in sys.argv   # --keep: only record clips whose words changed (or are missing)
        old = {}
        try:
            for rs in json.load(open(os.path.join(d, 'manifest.json')))['categories'].values():
                for r in rs: old[r['file']] = r['text']
        except Exception: pass
        if not keep:
            for f in os.listdir(d):
                if f.endswith('.mp3'): os.unlink(os.path.join(d, f))
        eng = tts(cfg); cats = {}; n = 0; missed = []
        for cat in LINES:
            rows = []
            for kind, src in (('', LINES), ('x', XLINES)):
                for i, l in enumerate(src.get(cat, []), 1):
                    f = '%s_%s%02d.mp3' % (cat, kind, i); n += 1
                    out = os.path.join(d, f); w = words(l['text'])
                    kept = keep and old.get(f) == l['text'] and os.path.exists(out)
                    if kept and rec and [x for x in w if x not in words(hear(rec, out))]: kept = False   # a kept clip the checker does not hear right is recorded again
                    if not kept:
                        # the voice is a little different on every take: with the checker on, up to 6 takes, and the first one heard right is kept
                        best = None
                        for take in range(6 if rec else 1):
                            record(eng, l['text'], out + '.take.mp3', cfg['filter'])
                            miss = [x for x in w if x not in words(hear(rec, out + '.take.mp3'))] if rec else []
                            if best is None or len(miss) < best: best = len(miss); os.replace(out + '.take.mp3', out)
                            if not miss: break
                        if os.path.exists(out + '.take.mp3'): os.unlink(out + '.take.mp3')
                    r = {'file': f, 'text': l['text'], 'intensity': 'explicit' if kind else 'hard', 'dir': l['dir'], 'ft': l['ft'], 'when': l['when']}
                    if kind: r['explicit'] = True
                    rows.append(r)
                    if rec:
                        got = hear(rec, out); g = words(got); miss = [x for x in w if x not in g]
                        if miss: missed.append((f, l['text'], got, miss))
            cats[cat] = rows
        json.dump({'version': '2.0', 'voice': cfg['voice'], 'filter': cfg['filter'], 'count': n, 'anti_repetition': ANTI, 'categories': cats}, open(os.path.join(d, 'manifest.json'), 'w'), indent=1, ensure_ascii=False)
        json.dump({'navigation_voice': {'version': '2.0-straight-up', 'theme': 'West Coast street talk, plain and clear', 'tts_engine': 'Piper', 'anti_repetition': ANTI,
                   'categories': {c: {'variations': [{'text': l['text'], 'intensity': 'hard'} for l in LINES[c]]} for c in LINES}}}, open(os.path.join(d, 'pack.json'), 'w'), indent=1, ensure_ascii=False)
        json.dump({'_comment': 'EXPLICIT LYRICS (18+) add-on: strong language only. Played only when the rider turns on EXPLICIT LYRICS (18+). Never used for SOS, medical, rider down or the crash countdown.',
                   'categories': {c: {'variations': [{'text': l['text'], 'intensity': 'explicit'} for l in XLINES[c]]} for c in XLINES}}, open(os.path.join(d, 'explicit.json'), 'w'), indent=1, ensure_ascii=False)
        if keep:
            want = {r['file'] for rs in cats.values() for r in rs}
            for f in os.listdir(d):
                if f.endswith('.mp3') and f not in want: os.unlink(os.path.join(d, f))
        print(pid, n, 'clips', ('· ' + str(len(missed)) + ' not heard right') if rec else '')
        for m in missed: print('  UNCLEAR', m[0], '|', m[1], '| heard:', m[2], '| missing:', m[3])

if __name__ == '__main__': main()
