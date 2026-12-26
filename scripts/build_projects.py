"""Generate the public gallery and anonymised case studies without external calls."""
import html
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]


def checked_image(root, image):
    if not isinstance(image, dict) or set(image) != {'file', 'alt'}:
        raise ValueError('Each screenshot needs file and alt')
    name = image['file']
    if not re.fullmatch(r'[a-z0-9-]+\.webp', name) or not image['alt'].strip():
        raise ValueError('Use a named local WebP with alt text')
    path = root/'assets/proyectos'/name
    if path.is_symlink() or not path.is_file():
        raise ValueError(f'Missing image: {name}')
    # Accept simple, lossy WebP exports only. No EXIF, XMP or trailing payloads.
    data = path.read_bytes()
    if not (data[:4] == b'RIFF' and data[8:16] == b'WEBPVP8 ' and len(data) > 30
            and data[23:26] == b'\x9d\x01\x2a' and int.from_bytes(data[4:8], 'little')+8 == len(data)
            and ((int.from_bytes(data[16:20], 'little')+21) & ~1) == len(data)):
        raise ValueError(f'Export {name} as lossy WebP without metadata')
    return tuple(int.from_bytes(data[i:i+2],'little') & 0x3fff for i in (26,28))


def read_projects(root=ROOT):
    records = json.loads((root/'content/projects.json').read_text(encoding='utf-8'))
    seen = set()
    allowed = {'key','name','description','status','stack','images','visibility','example'}
    for project in records:
        key = project['key']
        if not re.fullmatch('[a-z0-9-]+', key) or key in seen:
            raise ValueError('Invalid or duplicate project key')
        seen.add(key)
        public = project['visibility'] == 'public'
        if project['visibility'] not in ('public','private') or project['status'] != ('live' if public else 'case_study'):
            raise ValueError(f'Invalid visibility/status for {key}')
        if set(project) - (allowed | ({'url'} if public else set())):
            raise ValueError(f'Unsupported fields for {key}')
        images = project.get('images', [])
        if not isinstance(images, list):
            raise ValueError(f'Expected a list of images for {key}')
        if 'example' in project and (public or not isinstance(project['example'], str) or not project['example'].strip()):
            raise ValueError(f'Expected a nonempty private example for {key}')
        if public:
            url = urlsplit(project['url'])
            if url.scheme != 'https' or not url.hostname or url.username or url.password or len(images) != 1:
                raise ValueError('Live project requires HTTPS and exactly one screenshot')
        elif re.search(r'(?i)https?://|github\.com|[\w.+-]+@[\w.-]+|\d{10,}|-----BEGIN|<\?xml',json.dumps(project,ensure_ascii=False)):
            raise ValueError(f'Remove links and identifiers from {key}')
        if not isinstance(project['stack'], list) or not all(isinstance(v,str) and v.strip()
                for v in [project['name'],project['description'],*project['stack']]):
            raise ValueError(f'Missing data in {key}')
        for image in images:
            checked_image(root, image)
    return records


def markup(project, root):
    esc = html.escape
    name = esc(project['name'])
    key = project['key']
    stack = esc(', '.join(project['stack']))
    text = f'<p>{esc(project["description"])}</p>'
    if stack:
        text += f'<p class="stack">{stack}</p>'
    pictures = []
    for image in project.get('images', []):
        w,h = checked_image(root,image)
        pictures.append(f'<img loading="lazy" width="{w}" height="{h}" alt="{esc(image["alt"])}" src="assets/proyectos/{image["file"]}">')
    if project['visibility'] == 'public':
        return (f'<article id="proyecto-{key}"><a href="{esc(project["url"])}" target="_blank" rel="noopener noreferrer">'
                f'{pictures[0]}<h3>{name}<svg class="icon" aria-hidden="true"><use href="#i-external"/></svg></h3></a>{text}</article>')
    if project.get('example'):
        text += f'<p class="example"><strong>Ejemplo de uso</strong> {esc(project["example"])}</p>'
    gallery = ''.join(f'<figure>{img}<figcaption>{esc(desc["alt"])}</figcaption></figure>'
                      for img,desc in zip(pictures,project.get('images',[])))
    return f'<details class="case" id="proyecto-{key}"><summary>{name}</summary>{text}{gallery}</details>'


def build_projects(root=ROOT):
    records = read_projects(root)
    for visibility, output in [('public','projects'),('private','cases')]:
        entries = [markup(p,root) for p in records if p['visibility']==visibility]
        (root/f'content/generated-{output}.html').write_text('\n'.join(entries)+'\n',encoding='utf-8')
    return records


if __name__ == '__main__':
    build_projects()
