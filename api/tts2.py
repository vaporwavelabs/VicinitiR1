# Viciniti speech service, part 2: the Standard English and Standard Filipino voices (models in api/_tts2/).
# The service itself is api/tts.py; this file only runs it as a second function, because all five voice models do not fit
# in one (see the note at the top of api/tts.py and "functions" in vercel.json).
import importlib.util
import os

_spec = importlib.util.spec_from_file_location('viciniti_tts', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tts.py'))
_tts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_tts)


class handler(_tts.handler):
    pass
