"""Generate the compact filter JSON sidecar file."""

import json
from pathlib import Path, PurePosixPath


def filter_json_path(html_path: str) -> str:
    """Return the path of the filter JSON of a page, relative to the output directory.

    Directories are kept, so pages in different directories don't share a file:
    /mista.html → jsons/mista-filter.json, /typ/hotel/ → jsons/typ/hotel/index-filter.json.
    """
    path = f"{html_path}index.html" if html_path.endswith("/") else html_path
    p = PurePosixPath("jsons") / path.lstrip("/")
    return str(p.with_name(f"{p.stem}-filter.json"))


def generate_filter_json(
    page_cfg: dict,
    records: list[dict],
    output_dir: Path,
    html_path: str,
) -> None:
    """Write filter JSON of the page, see filter_json_path().

    Fields are controlled by filters.fields in page_cfg; if absent, all
    record fields are included.
    """
    fields: list[str] | None = page_cfg.get("filters", {}).get("fields")
    out = output_dir / filter_json_path(html_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    data = [{k: r.get(k) for k in fields} for r in records] if fields else list(records)

    out.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
