"""Validate project publication and fail closed on private links and identifiers."""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
from add_evidence import add_evidence
from build_projects import read_projects


class ProjectCases(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)/'site'
        for folder in ['content','assets/proyectos']:
            shutil.copytree(ROOT/folder, self.root/folder)
        (self.root/'social').mkdir()
        shutil.copyfile(ROOT/'index.html', self.root/'index.html')
        self.catalog = self.root/'content/projects.json'
        self.original = self.catalog.read_bytes()

    def test_only_reviewed_private_content(self):
        for key, kwargs in [('sri-xml', {}), ('equipaya', {'reviewed': True}),
                            ('sri-xml', {'reviewed': True, 'alt': 'Sin imagen'})]:
            with self.assertRaises(ValueError):
                add_evidence(key, 'Lote de prueba', root=self.root, **kwargs)
        for value in ['https://example.org', '1234567890123', 'test@example.org', '<?xml version="1.0"?>']:
            with self.assertRaises(ValueError):
                add_evidence('sri-xml', value, reviewed=True, root=self.root)
            self.assertEqual(self.catalog.read_bytes(), self.original)

    def test_private_case_cannot_publish_repository_url(self):
        records = json.loads(self.original)
        case = next(p for p in records if p['key'] == 'sri-xml')
        case['url'] = 'https://example.org/'
        self.catalog.write_text(json.dumps(records))
        with self.assertRaises(ValueError):
            read_projects(self.root)

    def test_example_escaped_and_generated(self):
        add_evidence('sri-xml', 'Lote de prueba <A>', reviewed=True, root=self.root)
        self.assertIn('Lote de prueba &lt;A&gt;', (self.root/'index.html').read_text())

    def test_webp_export_and_rollback(self):
        from PIL import Image
        source = self.root.parent/'input.png'
        original = Image.new('RGB', (1800, 900), 'white')
        exif = Image.Exif()
        exif[270] = 'Sample metadata'
        original.save(source, exif=exif)
        path = self.root/'assets/proyectos/sri-xml-1.webp'
        with self.assertRaises(ValueError):
            add_evidence('sri-xml', 'test@example.org', source, 'Estado del lote', reviewed=True, root=self.root)
        self.assertFalse(path.exists())
        add_evidence('sri-xml', 'Lote enviado', source, 'Estado del lote', reviewed=True, root=self.root)
        with Image.open(path) as opened:
            self.assertEqual(opened.size, (1600,800))
            self.assertFalse(opened.getexif())
        self.assertIn('Estado del lote', (self.root/'index.html').read_text())
