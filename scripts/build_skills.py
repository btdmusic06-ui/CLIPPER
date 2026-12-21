"""Publish clipper/skills to web/public/skills: plain text, plus a .zip Claude accepts as an upload.

Run after editing a skill:  python scripts/build_skills.py
"""
from __future__ import annotations

import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'clipper' / 'skills'
TARGET = ROOT / 'web' / 'public' / 'skills'


def build() -> list[str]:
    TARGET.mkdir(parents=True, exist_ok=True)
    names = []
    for path in sorted(SOURCE.glob('*/SKILL.md')):
        name = path.parent.name
        data = path.read_bytes().replace(b'\r\n', b'\n')
        (TARGET / f'{name}.md').write_bytes(data)
        # A fixed date keeps the archive identical from one build to the next.
        entry = zipfile.ZipInfo(f'{name}/SKILL.md', date_time=(2026, 1, 1, 0, 0, 0))
        entry.compress_type = zipfile.ZIP_DEFLATED
        entry.external_attr = 0o644 << 16
        with zipfile.ZipFile(TARGET / f'{name}.zip', 'w') as archive:
            archive.writestr(entry, data)
        names.append(name)
    return names


if __name__ == '__main__':
    print('Built:', ', '.join(build()))
