"""Original look presets for the Faceless local scene worker.

These are art-direction prompts, not filters that redraw imported photographs.
The palette is used for the Look picker; caption accents remain in the
existing supported brand palette. No assets, model downloads or services.
"""
from __future__ import annotations

from typing import Any


def _look(
    id: str, label: str, description: str, style: str,
    palette: tuple[tuple[int, int, int], ...], accent: str = '#38BDF8',
) -> dict[str, Any]:
    base, first, second = [list(color) for color in palette]
    return {
        'id': id, 'label': label, 'description': description,
        'visual_style': style, 'accent_hex': accent,
        'bg_top': base, 'bg_bot': base, 'orb_a': first,
        'orb_b': second, 'orb_c': base, 'grid_rgb': second,
    }


ADDITIONAL_THEMES = [
    _look(
        'comic_stickman', 'Comic Stickman',
        'Expressive black-line figures, clear poses and playful graphic bursts.',
        'original comic stick figures, round heads, thin black limbs, expressive poses, flat warm paper background, bold red accents, clean graphic composition',
        ((245, 239, 222), (32, 35, 38), (236, 84, 69)), '#FF6B2B',
    ),
    _look(
        'hand_drawn_watercolor', 'Hand-painted Watercolor',
        'Translucent pigments, soft washes and fine watercolor-paper texture.',
        'hand-painted watercolor illustration, translucent pigment washes, soft bleeding edges, textured cold-pressed paper, luminous muted natural colors, gentle painted shapes',
        ((246, 235, 213), (103, 169, 180), (208, 153, 170)),
    ),
    _look(
        'vintage_film', 'Vintage Film',
        'Warm analog colors, subtle grain and nostalgic natural lighting.',
        'vintage analog color film photograph, soft warm highlights, muted olive shadows, fine film grain, gentle lens softness, candid composition',
        ((50, 49, 39), (185, 143, 82), (180, 191, 157)), '#FF6B2B',
    ),
    _look(
        'minimal_editorial', 'Minimal Illustration',
        'Simple graphic objects, geometric shapes and generous negative space.',
        'minimal editorial vector illustration, simple geometric objects, clear silhouettes, limited navy cream ochre palette, abundant negative space, flat color, crisp outlines',
        ((247, 241, 222), (38, 65, 81), (223, 167, 66)),
    ),
    _look(
        'cinematic_realism', 'Cinematic Realism',
        'Realistic materials, motivated lighting and cinematic depth.',
        'photorealistic cinematic still, believable anatomy and materials, motivated natural lighting, restrained color grading, subtle depth of field, realistic location and atmosphere',
        ((21, 33, 38), (68, 122, 132), (214, 176, 128)),
    ),
    _look(
        'paper_cutout', 'Layered Paper Cutout',
        'Tactile paper shapes, layered silhouettes and delicate shadows.',
        'handcrafted layered paper cutout illustration, visible paper fibers, rounded cut shapes, soft cast shadows, warm craft colors, tactile depth, original forms',
        ((230, 215, 187), (197, 100, 78), (71, 133, 115)), '#FF6B2B',
    ),
    _look(
        'graphic_novel', 'Graphic Novel',
        'Bold ink contours, hatching and dramatic panel-like framing.',
        'original graphic novel illustration, bold black ink contours, controlled crosshatching, halftone texture, expressive silhouettes, limited crimson and charcoal colors, dramatic framing',
        ((23, 24, 28), (178, 52, 73), (228, 213, 192)), '#FF6B2B',
    ),
    _look(
        'cozy_clay', 'Cozy Clay',
        'Handmade clay-like objects, rounded details and soft miniature lighting.',
        'original handcrafted clay miniature scene, rounded sculpted forms, visible clay texture, soft diffuse studio light, pastel colors, shallow miniature depth of field',
        ((228, 209, 195), (147, 177, 152), (214, 135, 115)), '#FF6B2B',
    ),
    _look(
        'pixel_adventure', 'Pixel Adventure',
        'Crisp pixel-grid artwork and a limited retro-game color palette.',
        'original pixel art scene, crisp square pixel grid, low-resolution sprite-like forms, limited teal gold plum color palette, readable pixel silhouettes, no smooth gradients',
        ((36, 34, 64), (73, 159, 152), (245, 200, 104)), '#A855F7',
    ),
    _look(
        'ink_storybook', 'Ink Storybook',
        'Hand-drawn ink lines, lightly tinted paper and gentle storybook details.',
        'original ink and colored pencil storybook illustration, fine hand-drawn outlines, subtle ivory paper texture, soft colored pencil shading, charming organic shapes, balanced composition',
        ((244, 234, 215), (88, 123, 108), (151, 92, 73)), '#FF6B2B',
    ),
]
