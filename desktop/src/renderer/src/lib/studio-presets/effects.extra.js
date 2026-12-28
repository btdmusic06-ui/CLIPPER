// Extra original visual effects. Each id is rendered by effectRenderer engines.
export const EFFECT_EXTRAS = [
  {
    "id": "Soft Vignette",
    "cat": "Retro",
    "retro": false,
    "trending": true,
    "engine": "vignette",
    "thumbCss": "contrast(1.2) brightness(0.9)",
    "speed": false,
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Hard Vignette",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "vignette",
    "thumbCss": "contrast(1.3) brightness(0.82)",
    "speed": false,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Fine Scan",
    "cat": "Retro",
    "retro": true,
    "trending": true,
    "engine": "scanlines",
    "thumbCss": "contrast(1.18) saturate(0.9)",
    "speed": true,
    "params": {
      "density": 1.4
    }
  },
  {
    "id": "Thick Scan",
    "cat": "Retro",
    "retro": true,
    "trending": false,
    "engine": "scanlines",
    "thumbCss": "contrast(1.22)",
    "speed": true,
    "params": {
      "density": 0.7
    }
  },
  {
    "id": "Light Grain",
    "cat": "Retro",
    "retro": true,
    "trending": true,
    "engine": "grain",
    "thumbCss": "contrast(1.08) sepia(0.1)",
    "speed": true,
    "params": {
      "amount": 0.45
    }
  },
  {
    "id": "Heavy Grain",
    "cat": "Retro",
    "retro": true,
    "trending": false,
    "engine": "grain",
    "thumbCss": "contrast(1.12) sepia(0.16)",
    "speed": true,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "RGB Drift",
    "cat": "Color & Optics",
    "retro": true,
    "trending": true,
    "engine": "chromatic",
    "thumbCss": "saturate(1.3) hue-rotate(20deg)",
    "speed": true,
    "params": {
      "shift": 0.018
    }
  },
  {
    "id": "Wide Prism",
    "cat": "Color & Optics",
    "retro": false,
    "trending": true,
    "engine": "chromatic",
    "thumbCss": "saturate(1.45)",
    "speed": true,
    "params": {
      "shift": 0.03,
      "prism": true
    }
  },
  {
    "id": "Soft Bloom",
    "cat": "Light & Glow",
    "retro": false,
    "trending": true,
    "engine": "glow",
    "thumbCss": "brightness(1.24) saturate(1.15)",
    "speed": false,
    "params": {
      "bloom": true
    }
  },
  {
    "id": "Halo Glow",
    "cat": "Light & Glow",
    "retro": false,
    "trending": true,
    "engine": "glow",
    "thumbCss": "brightness(1.3)",
    "speed": false,
    "params": {
      "bloom": false
    }
  },
  {
    "id": "Amber Leak",
    "cat": "Light & Glow",
    "retro": true,
    "trending": true,
    "engine": "leak",
    "thumbCss": "sepia(0.3) saturate(1.4)",
    "speed": true,
    "params": {
      "color": "#ff8b38"
    }
  },
  {
    "id": "Rose Leak",
    "cat": "Light & Glow",
    "retro": false,
    "trending": false,
    "engine": "leak",
    "thumbCss": "saturate(1.3)",
    "speed": true,
    "params": {
      "color": "#ff6fa3"
    }
  },
  {
    "id": "Teal Leak",
    "cat": "Light & Glow",
    "retro": false,
    "trending": false,
    "engine": "leak",
    "thumbCss": "saturate(1.25)",
    "speed": true,
    "params": {
      "color": "#2dd4bf"
    }
  },
  {
    "id": "Warm Bokeh",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": true,
    "engine": "bokeh",
    "thumbCss": "brightness(1.12)",
    "speed": true,
    "params": {
      "tint": "#ffc36b"
    }
  },
  {
    "id": "Cool Bokeh",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": false,
    "engine": "bokeh",
    "thumbCss": "brightness(1.1)",
    "speed": true,
    "params": {
      "tint": "#7dd3fc"
    }
  },
  {
    "id": "Soft Rain",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": false,
    "engine": "rain",
    "thumbCss": "saturate(0.8) brightness(0.94)",
    "speed": true,
    "params": {
      "amount": 0.6
    }
  },
  {
    "id": "Heavy Rain",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": false,
    "engine": "rain",
    "thumbCss": "saturate(0.72) brightness(0.88)",
    "speed": true,
    "params": {
      "amount": 1.2
    }
  },
  {
    "id": "Light Snow",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": false,
    "engine": "snow",
    "thumbCss": "brightness(1.08)",
    "speed": true,
    "params": {
      "amount": 0.6
    }
  },
  {
    "id": "Heavy Snow",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": false,
    "engine": "snow",
    "thumbCss": "brightness(1.12)",
    "speed": true,
    "params": {
      "amount": 1.2
    }
  },
  {
    "id": "Gold Spark",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": true,
    "engine": "sparkle",
    "thumbCss": "brightness(1.16)",
    "speed": true,
    "params": {
      "color": "#ffe08a"
    }
  },
  {
    "id": "Ice Spark",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": false,
    "engine": "sparkle",
    "thumbCss": "brightness(1.14)",
    "speed": true,
    "params": {
      "color": "#bae6fd"
    }
  },
  {
    "id": "Warm Embers",
    "cat": "Atmosphere & Particles",
    "retro": true,
    "trending": false,
    "engine": "embers",
    "thumbCss": "sepia(0.2) contrast(1.12)",
    "speed": true,
    "params": {
      "color": "#ff7a1a"
    }
  },
  {
    "id": "Night Shake",
    "cat": "Motion & Zoom",
    "retro": false,
    "trending": true,
    "engine": "shake",
    "thumbCss": "contrast(1.1)",
    "speed": true,
    "params": {
      "amount": 1.2
    }
  },
  {
    "id": "Soft Pulse",
    "cat": "Motion & Zoom",
    "retro": false,
    "trending": false,
    "engine": "pulse",
    "thumbCss": "contrast(1.16)",
    "speed": true,
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Hard Pulse",
    "cat": "Motion & Zoom",
    "retro": false,
    "trending": true,
    "engine": "pulse",
    "thumbCss": "contrast(1.22)",
    "speed": true,
    "params": {
      "amount": 1.2
    }
  },
  {
    "id": "Slow Push",
    "cat": "Motion & Zoom",
    "retro": false,
    "trending": false,
    "engine": "kenburns",
    "thumbCss": "contrast(1.06)",
    "speed": true,
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Fast Punch",
    "cat": "Motion & Zoom",
    "retro": false,
    "trending": true,
    "engine": "zoompunch",
    "thumbCss": "contrast(1.18)",
    "speed": true,
    "params": {
      "amount": 1.1
    }
  },
  {
    "id": "Soft Handheld",
    "cat": "Motion & Zoom",
    "retro": false,
    "trending": false,
    "engine": "handheld",
    "thumbCss": "contrast(1.04)",
    "speed": true,
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Chunk Pixel",
    "cat": "Retro",
    "retro": true,
    "trending": true,
    "engine": "pixelate",
    "thumbCss": "contrast(1.3)",
    "speed": false,
    "params": {
      "amount": 1.2
    }
  },
  {
    "id": "Fine Pixel",
    "cat": "Retro",
    "retro": true,
    "trending": false,
    "engine": "pixelate",
    "thumbCss": "contrast(1.2)",
    "speed": false,
    "params": {
      "amount": 0.6
    }
  },
  {
    "id": "Cyan Wash",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "duotone",
    "thumbCss": "grayscale(1) hue-rotate(160deg)",
    "speed": false,
    "params": {
      "a": "#09203f",
      "b": "#38ef7d"
    }
  },
  {
    "id": "Rose Wash",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "duotone",
    "thumbCss": "grayscale(1) hue-rotate(-20deg)",
    "speed": false,
    "params": {
      "a": "#4c0519",
      "b": "#fb7185"
    }
  },
  {
    "id": "Gold Wash",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "duotone",
    "thumbCss": "grayscale(1) sepia(0.6)",
    "speed": false,
    "params": {
      "a": "#422006",
      "b": "#facc15"
    }
  },
  {
    "id": "Wide Bars",
    "cat": "Frame & Split",
    "retro": false,
    "trending": true,
    "engine": "letterbox",
    "thumbCss": "contrast(1.12)",
    "speed": false,
    "params": {
      "amount": 1.2
    }
  },
  {
    "id": "Thin Bars",
    "cat": "Frame & Split",
    "retro": false,
    "trending": false,
    "engine": "letterbox",
    "thumbCss": "contrast(1.08)",
    "speed": false,
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Mirror Y",
    "cat": "Frame & Split",
    "retro": false,
    "trending": false,
    "engine": "mirrorY",
    "thumbCss": "contrast(1.08)",
    "speed": false,
    "params": {}
  },
  {
    "id": "Soft Frame",
    "cat": "Frame & Split",
    "retro": false,
    "trending": false,
    "engine": "frame",
    "thumbCss": "contrast(1.08)",
    "speed": false,
    "params": {
      "hud": false
    }
  },
  {
    "id": "Rec Frame",
    "cat": "Frame & Split",
    "retro": true,
    "trending": true,
    "engine": "frame",
    "thumbCss": "contrast(1.1)",
    "speed": true,
    "params": {
      "hud": true
    }
  },
  {
    "id": "Warm Grade",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "grade",
    "thumbCss": "sepia(0.25) saturate(1.15)",
    "speed": false,
    "params": {
      "sepia": 0.28,
      "saturate": 1.12
    }
  },
  {
    "id": "Cool Grade",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "grade",
    "thumbCss": "hue-rotate(16deg) saturate(1.1)",
    "speed": false,
    "params": {
      "hue": 16,
      "saturate": 1.1
    }
  },
  {
    "id": "Punch Grade",
    "cat": "Color & Optics",
    "retro": false,
    "trending": true,
    "engine": "grade",
    "thumbCss": "contrast(1.28) saturate(1.2)",
    "speed": false,
    "params": {
      "contrast": 1.28,
      "saturate": 1.2
    }
  },
  {
    "id": "Fade Grade",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "grade",
    "thumbCss": "contrast(0.86) brightness(1.1)",
    "speed": false,
    "params": {
      "contrast": 0.86,
      "brightness": 1.1
    }
  },
  {
    "id": "Tape Warp",
    "cat": "Retro",
    "retro": true,
    "trending": true,
    "engine": "vhs",
    "thumbCss": "sepia(0.28) saturate(0.8)",
    "speed": true,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Tape Soft",
    "cat": "Retro",
    "retro": true,
    "trending": false,
    "engine": "vhs",
    "thumbCss": "sepia(0.18) saturate(0.88)",
    "speed": true,
    "params": {
      "amount": 0.6
    }
  },
  {
    "id": "Monitor Glow",
    "cat": "Retro",
    "retro": true,
    "trending": true,
    "engine": "crt",
    "thumbCss": "contrast(1.16) saturate(0.88)",
    "speed": true,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Security Cam",
    "cat": "Retro",
    "retro": true,
    "trending": false,
    "engine": "crt",
    "thumbCss": "contrast(1.2) grayscale(0.3)",
    "speed": true,
    "params": {
      "amount": 1.2
    }
  },
  {
    "id": "White Flash",
    "cat": "Light & Glow",
    "retro": false,
    "trending": true,
    "engine": "flash",
    "thumbCss": "brightness(1.5)",
    "speed": true,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Soft Strobe",
    "cat": "Light & Glow",
    "retro": false,
    "trending": false,
    "engine": "strobe",
    "thumbCss": "brightness(1.4) contrast(1.2)",
    "speed": true,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Hue Drift",
    "cat": "Color & Optics",
    "retro": false,
    "trending": true,
    "engine": "huecycle",
    "thumbCss": "saturate(1.4)",
    "speed": true,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Exposure Beat",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "exposure",
    "thumbCss": "brightness(1.2)",
    "speed": true,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Dot Screen",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "halftone",
    "thumbCss": "contrast(1.3) grayscale(0.2)",
    "speed": false,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Soft Blur",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "blur",
    "thumbCss": "blur(1.8px)",
    "speed": false,
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Deep Blur",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "blur",
    "thumbCss": "blur(3px)",
    "speed": false,
    "params": {
      "amount": 1.3
    }
  },
  {
    "id": "Edge Sharp",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "sharpen",
    "thumbCss": "contrast(1.28)",
    "speed": false,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Poster Pop",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "poster",
    "thumbCss": "contrast(1.5) saturate(1.4)",
    "speed": false,
    "params": {
      "amount": 1
    }
  },
  {
    "id": "Invert Soft",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "invert",
    "thumbCss": "invert(0.8)",
    "speed": false,
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Mono Soft",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "mono",
    "thumbCss": "grayscale(1)",
    "speed": false,
    "params": {
      "amount": 0.85
    }
  },
  {
    "id": "Dream Soft",
    "cat": "Light & Glow",
    "retro": false,
    "trending": true,
    "engine": "dream",
    "thumbCss": "brightness(1.2) saturate(1.2)",
    "speed": false,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Gate Soft",
    "cat": "Retro",
    "retro": true,
    "trending": false,
    "engine": "gate",
    "thumbCss": "sepia(0.3) contrast(1.12)",
    "speed": true,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Dust Soft",
    "cat": "Retro",
    "retro": true,
    "trending": false,
    "engine": "dust",
    "thumbCss": "sepia(0.3)",
    "speed": true,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Echo Soft",
    "cat": "Frame & Split",
    "retro": false,
    "trending": false,
    "engine": "echo",
    "thumbCss": "contrast(1.1)",
    "speed": true,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Kaleido Soft",
    "cat": "Frame & Split",
    "retro": false,
    "trending": true,
    "engine": "kaleido",
    "thumbCss": "saturate(1.2)",
    "speed": true,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Flare Soft",
    "cat": "Light & Glow",
    "retro": false,
    "trending": false,
    "engine": "flare",
    "thumbCss": "brightness(1.18)",
    "speed": true,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Confetti Soft",
    "cat": "Atmosphere & Particles",
    "retro": false,
    "trending": false,
    "engine": "confetti",
    "thumbCss": "saturate(1.3)",
    "speed": true,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Tilt Soft",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "tilt",
    "thumbCss": "contrast(1.1)",
    "speed": false,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Radial Soft",
    "cat": "Color & Optics",
    "retro": false,
    "trending": false,
    "engine": "radial",
    "thumbCss": "blur(1px) contrast(1.1)",
    "speed": false,
    "params": {
      "amount": 0.8
    }
  },
  {
    "id": "Mirror Soft",
    "cat": "Frame & Split",
    "retro": false,
    "trending": false,
    "engine": "mirrorX",
    "thumbCss": "contrast(1.08)",
    "speed": false,
    "params": {}
  },
  {
    "id": "Beat Soft",
    "cat": "Motion & Zoom",
    "retro": false,
    "trending": false,
    "engine": "beat",
    "thumbCss": "contrast(1.16)",
    "speed": true,
    "params": {
      "amount": 0.8
    }
  }
];
