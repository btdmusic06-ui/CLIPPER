"""edge-tts adapter that still speaks when the network engine is missing."""
from __future__ import annotations

from pathlib import Path

from clipper.generator import tts_edge
from clipper.generator.providers.base import ProviderStatus, TTSProvider


class EdgeTTSProvider(TTSProvider):
    name = 'edge-tts'

    def status(self) -> ProviderStatus:
        neural = tts_edge.edge_available()
        return ProviderStatus(
            self.name,
            True,
            'edge-tts ready' if neural else 'offline speech fallback ready',
            'free',
            {
                'engine': 'edge-tts' if neural else 'offline',
                'voice': tts_edge.DEFAULT_VOICE,
                'rate': tts_edge.DEFAULT_RATE,
                'pitch': tts_edge.DEFAULT_PITCH,
            },
        )

    def synthesize(
        self,
        text: str,
        out_path: str | Path,
        *,
        voice: str = tts_edge.DEFAULT_VOICE,
        rate: str = tts_edge.DEFAULT_RATE,
        pitch: str = tts_edge.DEFAULT_PITCH,
        offline: bool | None = None,
    ):
        return tts_edge.synthesize_beat(
            text, str(out_path), voice=voice, rate=rate, pitch=pitch, offline=offline,
        )
