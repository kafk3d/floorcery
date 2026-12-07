import io
import sys

import PIL
from PIL import Image

if PIL.__version__ != '12.0.0':
    raise RuntimeError('Catalog image rebuilding requires Pillow 12.0.0.')

image = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
if max(image.size) > 1024:
    raise ValueError('Catalog source textures must be at most 1024 pixels.')
image.save(sys.stdout.buffer, 'JPEG', quality=82, subsampling=0, optimize=True)
