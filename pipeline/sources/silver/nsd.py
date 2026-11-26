"""Shared by ess.py and sikt.py: both come from the same NSD API, so their variables have the same shape."""


def label(value: dict | None) -> str:
    return ((value or {}).get("en") or (value or {}).get("no") or "").strip()


def real_question(text: str) -> bool:
    """A question, not a variable label like 'ESS round' or 'Title of dataset'."""
    return "?" in text or len(text.split()) >= 6


def year(date: str | None) -> int | None:
    return int(date[:4]) if date else None


def sections(groups: list | None, parent: str | None = None) -> dict[str, str]:
    """variable id -> label of its innermost group."""
    found = {}
    for group in groups or []:
        name = label(group.get("label")) or parent
        found |= {v["id"]: name for v in group.get("variables") or []}
        found |= sections(group.get("variableGroups"), name)
    return found


def options(question_id: str, variable: dict) -> list[dict]:
    rows, seen = [], set()
    for edge in (variable.get("codeList") or {}).get("edges") or []:
        node = edge["node"]
        if node["value"] not in seen:                              # a code listed twice would break the table's key
            seen.add(node["value"])
            rows.append({"question_id": question_id, "code": node["value"], "label": label(node.get("label")) or node["value"],
                         "position": len(rows), "is_missing": bool(node.get("isMissing"))})
    return rows


def kind(variable: dict, opts: list[dict]) -> str:
    if sum(not o["is_missing"] for o in opts) >= 2:
        return "single"
    return {"STRING": "text", "DATETIME": "date"}.get(variable.get("dataType"), "numeric")


def counts(question_id: str, table: dict) -> list[dict]:
    """Bronze frequency table -> counts rows: the total, plus one row per country when the table has them (ESS).
    An empty code is a blank answer in the data; it becomes '(blank)', since an empty CSV cell would load as null."""
    rows = [{"question_id": question_id, "code": code or "(blank)", "group_by": "all", "group_value": "all", "n": n}
            for code, n in table["counts"].items()]
    return rows + [{"question_id": question_id, "code": code or "(blank)", "group_by": "country", "group_value": country, "n": n}
                   for country, by_code in (table.get("by_country") or {}).items() for code, n in by_code.items()]
