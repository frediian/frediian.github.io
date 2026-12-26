"""Add an approved, anonymised example or screenshot to a private case study."""
import argparse
import json
from pathlib import Path

from build_projects import ROOT, read_projects
from build_site import build_site


def export_capture(path, destination):
    from PIL import Image, ImageOps
    with Image.open(path, formats=('PNG', 'JPEG', 'WEBP')) as source:
        if getattr(source, 'is_animated', False):
            raise ValueError('Usa una captura estática.')
        image = ImageOps.exif_transpose(source).convert('RGBA')
        image.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
        # Start with an empty RGB canvas so no metadata or hidden pixels cross over.
        frame = Image.new('RGB', image.size, 'white')
        frame.paste(image, mask=image.getchannel('A'))
        frame.save(destination, format='WEBP', quality=88, method=6)


def add_evidence(key, example=None, screenshot=None, alt=None, *, reviewed=False, root=ROOT):
    if not reviewed or not (example or screenshot) or bool(screenshot) != bool(alt):
        raise ValueError('Confirma la revisión y añade un ejemplo o una captura con texto alternativo.')
    records = read_projects(root)
    case = next((p for p in records if p['key'] == key and p['visibility'] == 'private'), None)
    if case is None:
        raise ValueError('Usa el identificador de un caso privado del catálogo.')
    if example:
        case['example'] = example.strip()
    target = None
    catalog = root/'content/projects.json'
    original = catalog.read_bytes()
    try:
        if screenshot:
            if screenshot.resolve().is_relative_to(root.resolve()):
                raise ValueError('Mantén el archivo original fuera de la carpeta pública.')
            images = case.setdefault('images', [])
            name = f'{key}-{len(images) + 1}.webp'
            path = root/'assets/proyectos'/name
            with path.open('xb') as stream:
                target = path
                export_capture(screenshot, stream)
            images.append({'file': name, 'alt': alt.strip()})
        catalog.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        read_projects(root)
        build_site(root)
    except Exception:
        catalog.write_bytes(original)
        if target:
            target.unlink(missing_ok=True)
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('key', help='Por ejemplo, sri-woocommerce o sri-xml')
    parser.add_argument('--screenshot', type=Path)
    parser.add_argument('--alt')
    parser.add_argument('--example')
    parser.add_argument('--reviewed', action='store_true', required=True,
                        help='Confirmo que revisé la información visible y que es apta para publicación.')
    try:
        add_evidence(**vars(parser.parse_args()))
    except (OSError, ValueError, ImportError) as error:
        parser.error(str(error))
    print('Ejemplo preparado. Revisa los cambios antes de publicar.')
