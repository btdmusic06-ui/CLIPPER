// Extra original transitions. Each engine is implemented in transitionRenderer.
export const TRANSITION_EXTRAS = [
  {
    "id": "Dip Navy",
    "cat": "Basic & Fade",
    "trending": true,
    "engine": "dip",
    "cls": "fade-black",
    "params": {
      "color": "#0b1220"
    }
  },
  {
    "id": "Dip Cream",
    "cat": "Basic & Fade",
    "trending": false,
    "engine": "dip",
    "cls": "fade-white",
    "params": {
      "color": "#f5efe2"
    }
  },
  {
    "id": "Dip Rose",
    "cat": "Basic & Fade",
    "trending": false,
    "engine": "dip",
    "cls": "fade-white",
    "params": {
      "color": "#9f1239"
    }
  },
  {
    "id": "Dip Teal",
    "cat": "Basic & Fade",
    "trending": false,
    "engine": "dip",
    "cls": "fade-black",
    "params": {
      "color": "#134e4a"
    }
  },
  {
    "id": "Cross Soft",
    "cat": "Basic & Fade",
    "trending": true,
    "engine": "dissolve",
    "cls": "dissolve",
    "params": {}
  },
  {
    "id": "Luma Soft",
    "cat": "Basic & Fade",
    "trending": false,
    "engine": "luma",
    "cls": "dissolve",
    "params": {}
  },
  {
    "id": "Flash Gold",
    "cat": "Light & Flash",
    "trending": true,
    "engine": "flashcolor",
    "cls": "flash",
    "params": {
      "color": "#fde68a"
    }
  },
  {
    "id": "Flash Cyan",
    "cat": "Light & Flash",
    "trending": false,
    "engine": "flashcolor",
    "cls": "flash",
    "params": {
      "color": "#67e8f9"
    }
  },
  {
    "id": "Flash Rose",
    "cat": "Light & Flash",
    "trending": false,
    "engine": "flashcolor",
    "cls": "flash",
    "params": {
      "color": "#fb7185"
    }
  },
  {
    "id": "Leak Amber",
    "cat": "Light & Flash",
    "trending": true,
    "engine": "leak",
    "cls": "light-leak",
    "params": {
      "color": "#ff8b38"
    }
  },
  {
    "id": "Leak Violet",
    "cat": "Light & Flash",
    "trending": false,
    "engine": "leak",
    "cls": "light-leak",
    "params": {
      "color": "#a78bfa"
    }
  },
  {
    "id": "Slide NE",
    "cat": "Slide & Push",
    "trending": false,
    "engine": "slide",
    "cls": "slide-left",
    "params": {
      "dx": 1,
      "dy": -1
    }
  },
  {
    "id": "Slide NW",
    "cat": "Slide & Push",
    "trending": false,
    "engine": "slide",
    "cls": "slide-left",
    "params": {
      "dx": -1,
      "dy": -1
    }
  },
  {
    "id": "Slide SE",
    "cat": "Slide & Push",
    "trending": false,
    "engine": "slide",
    "cls": "slide-up",
    "params": {
      "dx": 1,
      "dy": 1
    }
  },
  {
    "id": "Slide SW",
    "cat": "Slide & Push",
    "trending": false,
    "engine": "slide",
    "cls": "slide-up",
    "params": {
      "dx": -1,
      "dy": 1
    }
  },
  {
    "id": "Push NE",
    "cat": "Slide & Push",
    "trending": false,
    "engine": "push",
    "cls": "push",
    "params": {
      "dx": 1,
      "dy": -1
    }
  },
  {
    "id": "Push SW",
    "cat": "Slide & Push",
    "trending": false,
    "engine": "push",
    "cls": "push",
    "params": {
      "dx": -1,
      "dy": 1
    }
  },
  {
    "id": "Wipe Diag Up",
    "cat": "Wipe & Shape",
    "trending": true,
    "engine": "diag",
    "cls": "wipe",
    "params": {
      "dir": 1
    }
  },
  {
    "id": "Wipe Diag Down",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "diag",
    "cls": "wipe",
    "params": {
      "dir": -1
    }
  },
  {
    "id": "Wipe Corner",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "corner",
    "cls": "wipe",
    "params": {}
  },
  {
    "id": "Iris Open",
    "cat": "Wipe & Shape",
    "trending": true,
    "engine": "iris",
    "cls": "circle",
    "params": {
      "open": true
    }
  },
  {
    "id": "Box Wipe",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "box",
    "cls": "circle",
    "params": {}
  },
  {
    "id": "Star Wipe",
    "cat": "Wipe & Shape",
    "trending": true,
    "engine": "star",
    "cls": "circle",
    "params": {}
  },
  {
    "id": "Blinds H",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "blinds",
    "cls": "wipe",
    "params": {
      "axis": "h"
    }
  },
  {
    "id": "Blinds V",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "blinds",
    "cls": "slide-up",
    "params": {
      "axis": "v"
    }
  },
  {
    "id": "Split Vertical",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "splitv",
    "cls": "wipe",
    "params": {}
  },
  {
    "id": "Zoom In Soft",
    "cat": "Zoom & Spin",
    "trending": true,
    "engine": "zoom",
    "cls": "zoom",
    "params": {
      "mode": "in"
    }
  },
  {
    "id": "Zoom Out Soft",
    "cat": "Zoom & Spin",
    "trending": false,
    "engine": "zoom",
    "cls": "zoom",
    "params": {
      "mode": "out"
    }
  },
  {
    "id": "Spin Reverse",
    "cat": "Zoom & Spin",
    "trending": false,
    "engine": "spin",
    "cls": "zoom",
    "params": {
      "turns": -0.5
    }
  },
  {
    "id": "Spin Full",
    "cat": "Zoom & Spin",
    "trending": true,
    "engine": "spin",
    "cls": "zoom",
    "params": {
      "turns": 1
    }
  },
  {
    "id": "Flip V",
    "cat": "Zoom & Spin",
    "trending": false,
    "engine": "flipv",
    "cls": "push",
    "params": {}
  },
  {
    "id": "Roll Left",
    "cat": "Zoom & Spin",
    "trending": false,
    "engine": "roll",
    "cls": "push",
    "params": {
      "dir": -1
    }
  },
  {
    "id": "Roll Right",
    "cat": "Zoom & Spin",
    "trending": false,
    "engine": "roll",
    "cls": "push",
    "params": {
      "dir": 1
    }
  },
  {
    "id": "Glitch Vertical",
    "cat": "Glitch & Retro",
    "trending": true,
    "engine": "glitchv",
    "cls": "glitch",
    "params": {}
  },
  {
    "id": "Tape Cut",
    "cat": "Glitch & Retro",
    "trending": true,
    "engine": "vhs",
    "cls": "glitch",
    "params": {}
  },
  {
    "id": "Scan Cut",
    "cat": "Glitch & Retro",
    "trending": false,
    "engine": "scan",
    "cls": "glitch",
    "params": {}
  },
  {
    "id": "Pixel Soft",
    "cat": "Glitch & Retro",
    "trending": false,
    "engine": "pixel",
    "cls": "glitch",
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Pixel Hard",
    "cat": "Glitch & Retro",
    "trending": true,
    "engine": "pixel",
    "cls": "glitch",
    "params": {
      "amount": 1.3
    }
  },
  {
    "id": "Shake Soft",
    "cat": "Glitch & Retro",
    "trending": false,
    "engine": "shake",
    "cls": "shake",
    "params": {
      "amount": 0.6
    }
  },
  {
    "id": "Shake Hard",
    "cat": "Glitch & Retro",
    "trending": false,
    "engine": "shake",
    "cls": "shake",
    "params": {
      "amount": 1.3
    }
  },
  {
    "id": "Blur Soft",
    "cat": "Blur & Wave",
    "trending": false,
    "engine": "blur",
    "cls": "blur",
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Blur Hard",
    "cat": "Blur & Wave",
    "trending": true,
    "engine": "blur",
    "cls": "blur",
    "params": {
      "amount": 1.3
    }
  },
  {
    "id": "Focus Soft",
    "cat": "Blur & Wave",
    "trending": false,
    "engine": "focus",
    "cls": "focus",
    "params": {}
  },
  {
    "id": "Whip Up",
    "cat": "Blur & Wave",
    "trending": false,
    "engine": "whip",
    "cls": "blur",
    "params": {
      "axis": "y"
    }
  },
  {
    "id": "Wave Soft",
    "cat": "Blur & Wave",
    "trending": false,
    "engine": "wave",
    "cls": "blur",
    "params": {
      "amount": 0.7
    }
  },
  {
    "id": "Wave Hard",
    "cat": "Blur & Wave",
    "trending": false,
    "engine": "wave",
    "cls": "blur",
    "params": {
      "amount": 1.3
    }
  },
  {
    "id": "Checker Cut",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "checker",
    "cls": "wipe",
    "params": {}
  },
  {
    "id": "Mosaic Cut",
    "cat": "Glitch & Retro",
    "trending": false,
    "engine": "mosaic",
    "cls": "glitch",
    "params": {}
  },
  {
    "id": "Door Left",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "door",
    "cls": "wipe",
    "params": {
      "dir": -1
    }
  },
  {
    "id": "Door Right",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "door",
    "cls": "wipe",
    "params": {
      "dir": 1
    }
  },
  {
    "id": "Clock Reverse",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "clock",
    "cls": "circle",
    "params": {
      "dir": -1
    }
  },
  {
    "id": "Diamond Soft",
    "cat": "Wipe & Shape",
    "trending": false,
    "engine": "diamond",
    "cls": "circle",
    "params": {}
  }
];
