"""What to tell the operator when a file or Caddy was changed by something else. Names only, never contents."""
from site_rules import Refused

NEXT = ("Nothing was overwritten. Keep a copy of the change outside this folder, never delete pending.json, "
        "then run: edge_site.py recover")


class ExternalChange(Refused):
    """Someone else changed a file or Caddy meanwhile. Nothing is overwritten and the journal stays."""


def edited(found, wanted, name):
    """`wanted` lists the acceptable sets of files. Says which files differ and what each should be again."""
    nearest = min(wanted, key=lambda sites: len(differing(found, sites)))
    advice = []
    for site in differing(found, nearest):
        if site == name:
            goal = "the text in pending.json" if any(name in sites for sites in wanted) else "absent"
            goal += " or absent" if goal != "absent" and any(name not in sites for sites in wanted) else ""
        else:
            goal = "as it was before this operation" if site in nearest else "absent"
        advice.append(f"{site}.caddy (must be {goal})")
    return ExternalChange(f"changed by hand meanwhile: {', '.join(advice)}. {NEXT}")


def differing(found, wanted):
    return sorted(site for site in found.keys() | wanted.keys() if found.get(site) != wanted.get(site))


def other_config():
    return ExternalChange("Caddy runs something this operation did not load. Undo any manual reload; "
                          f"if the review route is on, run enable-review.sh off. {NEXT}")
