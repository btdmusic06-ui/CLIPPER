"""Local AI video cutout: keep edges stable without painting old subjects over new frames."""
import numpy as np
import pytest

from clipper import video_tools as vt


def test_cut_and_motion_do_not_keep_an_old_silhouette():
    old = np.zeros((32, 64), np.float32)
    old[8:24, :20] = 1
    current = np.zeros_like(old)
    current[8:24, 42:60] = 1
    actual = vt.stabilize_mask(current, old)
    np.testing.assert_array_equal(actual, current)
    old_fixed = (1 - vt.MASK_SMOOTHING) * current + vt.MASK_SMOOTHING * old
    assert old_fixed[10, 4] > .3 and actual[10, 4] == 0
    assert old_fixed[10, 48] < .7 and actual[10, 48] == 1


def test_small_edge_flicker_is_damped_without_clamping_the_first_frame():
    alpha = np.array([[0, .50, .78, 1]], dtype=np.float32)
    assert vt.stabilize_mask(alpha, None) is alpha
    out = vt.stabilize_mask(alpha, np.array([[1, .53, .74, 0]], dtype=np.float32))
    assert 0.50 < out[0, 1] < .53 and .74 < out[0, 2] < .78
    assert out[0, 0] == 0 and out[0, 3] == 1 and out.dtype == np.float32


@pytest.mark.parametrize('bad', ['blue', '#abc', '#ff00ff00', '#00000g', None, [], 123, '#112233;other'])
def test_solid_colour_only_accepts_six_hex_digits(bad):
    with pytest.raises(ValueError, match='RRGGBB'):
        vt.normalize_options('remove_background', {'background':'solid', 'colour':bad})


def test_solid_colour_composites_exact_channels_and_preserves_old_options():
    opts = vt.normalize_options('remove_background', {'background':'solid', 'colour':'#1f46C2'})
    assert opts == {'background':'solid', 'colour':'#1F46C2'}
    rgb = np.full((1, 3, 3), 255, np.uint8)
    out = vt.compose_frame(rgb, np.array([[0, .5, 1]], np.float32), **opts)
    np.testing.assert_array_equal(out[0], [[31,70,194], [143,163,225], [255,255,255]])
    assert vt.normalize_options('remove_background', {'background':'white', 'colour':'bad'}) == {'background':'white'}
