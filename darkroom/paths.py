"""Where things live. The licensed match data always stays outside this repository."""

from __future__ import annotations

import os
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
#: The local clone of github.com/cloud9esports/stl-hackathon-2026-grid-starter
DATA = Path(os.environ.get("STL_DATA_DIR", HERE.parent / "stl-hackathon-2026-grid-starter"))
#: Everything built from the match data. It contains licensed data, so git never sees it.
CACHE = Path(os.environ.get("LONG_EXPOSURE_CACHE", HERE / "cache"))
#: Aggregates over all teams (floors of the maps, league averages). These hold no single match and are in git.
SHARED = HERE / "darkroom" / "shared"


def need_data() -> Path:
    if not (DATA / "val" / "series.csv").exists():
        raise SystemExit(
            f"The GRID data was not found in {DATA}.\n"
            "Clone it next to this project, or point STL_DATA_DIR at your copy:\n"
            "  git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git"
        )
    return DATA
