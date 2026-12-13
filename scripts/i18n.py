"""
UI strings for the smoke tests, read from the app's own dictionaries (apps/web/src/i18n/<locale>/).
The locale must match the build under test: INKFRAME_LOCALE=en|zh-Hant (default en, like the build).

    from i18n import T, LOCALE
    T("common.admin.actions.publish")          # "Publish →" / "發布 →"
    T("components/admin/trash-manager.restoredItems", 1, "")            # placeholders {0},{1} filled in order
"""
import json
import os
import subprocess

LOCALE = os.environ.get("INKFRAME_LOCALE", "en") or "en"
_HERE = os.path.dirname(os.path.abspath(__file__))
_D = json.loads(subprocess.check_output(["node", "--no-warnings", os.path.join(_HERE, "i18n-json.mjs"), LOCALE]))


def T(key, *args):
    ones = [i for i, a in enumerate(args) if isinstance(a, int) and a == 1]
    s = _D[key]
    if len(ones) == 1 and f"{key}#one{ones[0]}" in _D:
        s = _D[f"{key}#one{ones[0]}"]
    for i, a in enumerate(args):
        s = s.replace("{%d}" % i, str(a))
    return s


def pre(key):
    """Text of an entry up to its first placeholder (for prefix matches such as 'Restored to v')."""
    s = _D[key]
    i = s.find("{0}")
    return s if i < 0 else s[:i]
