"""Hosted provider sign-in (Google, GitHub, Discord, Microsoft) in web/app/gpu.

The flow is TypeScript, so these run the Node checks in web/scripts. They cover sign-in that
starts on a domain other than the one registered with the providers, the engine session that
direct rewrites (CLIPPER_API_URL) need, and connecting a provider to an existing account.
They also check that the Studio takes gateway or direct mode from the build, not the hostname.
"""
import shutil
import subprocess
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parents[1] / 'web'


def _node():
    node = shutil.which('node')
    if not node:
        pytest.skip('Node.js is not installed')
    strips = subprocess.run([node, '-p', 'process.features.typescript || ""'], capture_output=True, text=True)
    if not strips.stdout.strip():
        pytest.skip('Node.js cannot run TypeScript directly (needs 23.6+ or 22.18+)')
    return node


def _run(script):
    result = subprocess.run(
        [_node(), str(WEB / 'scripts' / script)], cwd=WEB, capture_output=True, text=True, timeout=120,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_sign_in_from_another_domain_returns_there_with_an_engine_session():
    _run('handoff-check.mjs')


@pytest.mark.skipif(not (WEB / 'node_modules' / 'openid-client').is_dir(), reason='run npm ci in web first')
def test_provider_flows_callback_origin_and_link_step():
    _run('provider-check.mjs')


def test_studio_takes_gateway_mode_from_the_build_not_the_hostname():
    # Direct mode (CLIPPER_API_URL set) must give every domain, clipper-wheat included, the full
    # Studio: account creation, the workspace refresh and full-size video uploads.
    _run('gateway-check.mjs')
