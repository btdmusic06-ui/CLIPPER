"""Provider contracts for images, video, speech, and visual QA.

Compositor, planner, and future MCP tools depend on these types, not on a
specific model host. Paid adapters must stay unavailable when their keys are
absent so the default tier remains local and free.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


class ProviderError(RuntimeError):
    """A provider failed while it was expected to run."""


class ProviderUnavailable(ProviderError):
    """The provider cannot run here. Callers should use the free local tier."""


class CostCapExceeded(ProviderError):
    """A quoted cloud render costs more than the caller's cap."""


@dataclass
class ProviderStatus:
    name: str
    available: bool
    reason: str
    tier: str
    details: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        return {
            'name': self.name,
            'available': self.available,
            'reason': self.reason,
            'tier': self.tier,
            'details': self.details,
        }


@dataclass
class QAVerdict:
    passed: bool
    reasons: list[str]
    arms: int | None = None
    legs: int | None = None
    safe_zone: bool = False
    details: dict[str, Any] = field(default_factory=dict)


class ImageProvider(ABC):
    name: str

    @abstractmethod
    def status(self) -> ProviderStatus:
        """Report readiness without spending money or starting a render."""

    @abstractmethod
    def generate_keyframe(
        self,
        prompt: str,
        out_path: str | Path,
        *,
        negative_prompt: str = '',
        width: int = 1080,
        height: int = 1920,
        seed: int = 0,
        metadata: dict[str, Any] | None = None,
    ) -> Path:
        """Write one vertical keyframe and return its path."""


class VideoProvider(ABC):
    name: str

    @abstractmethod
    def status(self) -> ProviderStatus:
        """Report readiness without spending money or starting a render."""

    @abstractmethod
    def animate(
        self,
        keyframe: str | Path,
        out_path: str | Path,
        *,
        duration_s: float,
        motion: str = '',
        prompt: str = '',
        seed: int = 0,
        metadata: dict[str, Any] | None = None,
    ) -> Path:
        """Turn one keyframe into a silent vertical shot."""


class TTSProvider(ABC):
    name: str

    @abstractmethod
    def status(self) -> ProviderStatus:
        """Report whether neural TTS or the offline fallback is active."""

    @abstractmethod
    def synthesize(
        self,
        text: str,
        out_path: str | Path,
        *,
        voice: str,
        rate: str,
        pitch: str,
        offline: bool | None = None,
    ) -> Any:
        """Write narration plus word timings for one beat."""


class VLMQAProvider(ABC):
    name: str

    @abstractmethod
    def inspect(self, image_path: str | Path, expectations: dict[str, Any] | None = None) -> QAVerdict:
        """Check anatomy and framing. Local heuristics satisfy this on the free tier."""
