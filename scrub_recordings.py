"""Blank known secrets out of Playwright trace files after a run.

A trace records every action with its arguments, so `fill(password)` puts
the password in plain text in trace.zip -- and the network log keeps the
login request's body too. Seen live: the project's login password and a
HITL admin code in the traces anyone can download from the run page. The
test code never holds them (it reads process.env); this closes the other
copies. Every trace.zip under the run folder is rewritten -- each round's
test-results and the HTML report's own copies, plus the zip the HTML report
embeds in its index.html (its steps show fill values) -- with each secret,
in the forms it takes there (as typed, JSON-escaped, URL-encoded), replaced
by ***. Best-effort: a file that can't be rewritten is left as it was,
logged.

The same file also runs ON ITS OWN inside a GitHub CI job, before the run's files are uploaded
(``python3 scrub_recordings.py playwright-report test-results``, secrets from the job's
environment): the copy GitHub keeps used to hold the real password, only our downloaded copy was
masked (security audit 2026-12-10). So it imports nothing but Python's own modules.
"""
import base64
import io
import json
import logging
import os
import re
import zipfile
from pathlib import Path
from urllib.parse import quote, quote_plus

# Windows' long-path prefix (the same as playwright_runner's; repeated here so this file runs alone).
_WINDOWS_LONG_PATH = "\\\\?\\"

logger = logging.getLogger(__name__)

MASK = b"***"
_JS_URI_SAFE = "!'()*~"
# A recording is a few MB to a few hundred. A bigger file, or a zip whose member says it unpacks to
# more (a zip bomb), would take the memory of whatever reads it -- and could not be masked safely --
# so it is deleted instead (security audit 2026-12-10). Kept here, not imported: this file runs alone.
MAX_FILE_BYTES = 512 * 1024 * 1024
MAX_MEMBER_BYTES = 512 * 1024 * 1024


class _TooBig(Exception):
    pass
# Shorter values would match ordinary text all over a trace.
_MIN_SECRET_CHARS = 4
# The report data Playwright's HTML report keeps inside its index.html.
_EMBEDDED_ZIP_RE = re.compile(rb"(data:application/zip;base64,)([A-Za-z0-9+/=]+)")


def secret_forms(secrets) -> list[bytes]:
    """Each secret as it can appear inside a trace, longest first."""
    forms: set[bytes] = set()
    for secret in secrets:
        if not isinstance(secret, str) or len(secret) < _MIN_SECRET_CHARS:
            continue
        for form in (
            secret,
            json.dumps(secret)[1:-1],
            quote(secret, safe=""),
            quote_plus(secret, safe=""),
            # JavaScript's encodeURIComponent leaves !'()*~ as they are (a page's own request).
            quote(secret, safe=_JS_URI_SAFE),
            quote_plus(secret, safe=_JS_URI_SAFE),
        ):
            forms.add(form.encode("utf-8"))
    return sorted(forms, key=len, reverse=True)


def _files(folder: Path, suffixes: tuple[str, ...]) -> list[str]:
    root = os.path.abspath(folder)
    if os.name == "nt" and not root.startswith(_WINDOWS_LONG_PATH):
        root = _WINDOWS_LONG_PATH + root
    # Ordinary files only: a named pipe would make the read wait for ever (isfile is False for it).
    # A run's installed packages (node_modules) are never ours to rewrite, and there are thousands.
    found = []
    for parent, dirs, files in os.walk(root):
        dirs[:] = [name for name in dirs if name != "node_modules"]
        found += [
            os.path.join(parent, name)
            for name in files
            if name.endswith(suffixes) and os.path.isfile(os.path.join(parent, name))
        ]
    return found


def _read_or_remove(path: str) -> bytes:
    """The file's bytes; a file over MAX_FILE_BYTES is deleted and _TooBig raised."""
    if os.path.getsize(path) > MAX_FILE_BYTES:
        raise _TooBig(path)
    with open(path, "rb") as handle:
        return handle.read()


def _scrubbed_zip_bytes(data: bytes, forms: list[bytes]) -> bytes | None:
    """The zip ``data`` with the secrets masked, or None if none were in it."""
    with zipfile.ZipFile(io.BytesIO(data)) as source:
        if any(info.file_size > MAX_MEMBER_BYTES for info in source.infolist()):
            raise _TooBig("zip member")
        members = [(info, source.read(info)) for info in source.infolist()]
    changed = False
    cleaned = []
    for info, content in members:
        new = content
        for form in forms:
            if form in new:
                new = new.replace(form, MASK)
        changed = changed or new is not content
        cleaned.append((info, new))
    if not changed:
        return None
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target:
        for info, content in cleaned:
            target.writestr(info, content)
    return out.getvalue()


def _remove(path: str) -> int:
    """Delete a file too big to read or mask safely; 1 when it went."""
    try:
        os.remove(path)
        logger.warning("Removed %s: too big to mask safely", path)
        return 1
    except OSError:
        logger.warning("Could not remove %s, too big to mask", path)
        return 0


def _write(path: str, data: bytes) -> None:
    temp = path + ".scrub"
    with open(temp, "wb") as handle:
        handle.write(data)
    os.replace(temp, path)


def _scrub_zip(path: str, forms: list[bytes]) -> bool:
    """Rewrite one zip with the secrets masked; True if anything changed."""
    new = _scrubbed_zip_bytes(_read_or_remove(path), forms)
    if new is None:
        return False
    _write(path, new)
    return True


def _scrub_report_page(path: str, forms: list[bytes], rewritten=None) -> bool:
    """Mask the secrets in the zip an HTML report embeds as base64."""
    before = _read_or_remove(path)
    changed = False

    def _swap(match: re.Match) -> bytes:
        nonlocal changed
        try:
            new = _scrubbed_zip_bytes(base64.b64decode(match.group(2)), forms)
        except (ValueError, zipfile.BadZipFile):
            return match.group(0)
        if new is None:
            return match.group(0)
        changed = True
        return match.group(1) + base64.b64encode(new)

    page = _EMBEDDED_ZIP_RE.sub(_swap, before)
    if changed:
        _write(path, page)
        if rewritten:
            rewritten(path, before, page)
    return changed


def _scrub_each(paths: list[str], scrub, failed: list[str] | None) -> int:
    """``scrub`` every file; returns how many changed. One that can't be rewritten is left as it was,
    logged and added to ``failed``."""
    changed = 0
    for path in paths:
        try:
            changed += bool(scrub(path))
            continue
        except _TooBig:
            if _remove(path):
                changed += 1
                continue
        except Exception:  # noqa: BLE001 -- best-effort, never fail a finished run
            logger.warning("Could not blank secrets in %s", path, exc_info=True)
        if failed is not None:
            failed.append(path)
    return changed


def scrub_secrets_in_traces(
    folder: Path | str | None, secrets, *, failed: list[str] | None = None, rewritten=None
) -> int:
    """Mask ``secrets`` in every trace zip and HTML report page under
    ``folder``. Returns how many files were rewritten. Never raises.
    ``failed`` collects the files that could not be cleaned; ``rewritten(path, before, after)``
    is told about each report page that changed."""
    forms = secret_forms(secrets)
    if not forms or not folder or not os.path.isdir(folder):
        return 0

    def scrub(path: str) -> bool:
        if path.endswith(".html"):
            return _scrub_report_page(path, forms, rewritten)
        return zipfile.is_zipfile(path) and _scrub_zip(path, forms)

    return _scrub_each(_files(Path(folder), (".zip", ".html")), scrub, failed)


# Plain-text files: the results (an error can quote a typed value; Playwright's JSON report copies the
# whole run config, httpCredentials.password included -- BUG-015), the JUnit report and the failure
# notes. The CI job masks them before the upload; a local run once the backend has read them
# (scrub_run_folder, after the last repair round: nothing reads them again, the report rebuild
# works from the database).
_TEXT_SUFFIXES = (".json", ".md", ".txt", ".xml")


def _scrub_text(path: str, forms: list[bytes]) -> bool:
    data = _read_or_remove(path)
    new = data
    for form in forms:
        new = new.replace(form, MASK)
    if new == data:
        return False
    _write(path, new)
    return True


def secrets_from_env(environ) -> list[str]:
    """The secrets a CI job holds: the app's password and every secret answer."""
    values: list = [environ.get("APP_PASSWORD")]
    try:
        answers = json.loads(environ.get("HITL_SECRETS_JSON") or "{}")
    except ValueError:
        answers = {}
    if isinstance(answers, dict):
        values += list(answers.values())
    return [value for value in values if isinstance(value, str)]


def scrub_folders_for_upload(folders, secrets, *, failed: list[str] | None = None, rewritten=None) -> int:
    """What the CI job runs: the traces and report pages, plus the plain-text results and notes."""
    forms = secret_forms(secrets)
    changed = 0
    for folder in folders:
        changed += scrub_secrets_in_traces(folder, secrets, failed=failed, rewritten=rewritten)
        if not forms or not os.path.isdir(folder):
            continue
        changed += _scrub_each(
            _files(Path(folder), _TEXT_SUFFIXES), lambda path: _scrub_text(path, forms), failed
        )
    return changed


def scrub_run_folder(
    folder: Path | str | None, secrets, *, failed: list[str] | None = None, rewritten=None
) -> int:
    """A finished run's whole folder, after the backend has read it: traces, report pages and the
    plain-text results and notes (results.json and junit.xml are served as run files). Never raises:
    ``failed`` names what is still as it was (the folder itself, when it could not even be read)."""
    if not folder:
        return 0
    try:
        return scrub_folders_for_upload([str(folder)], secrets, failed=failed, rewritten=rewritten)
    except Exception:  # noqa: BLE001 -- best-effort, never fail a finished run
        logger.warning("Could not blank secrets in %s", folder, exc_info=True)
        if failed is not None:
            failed.append(str(folder))
        return 0


if __name__ == "__main__":
    import sys

    logging.basicConfig(level=logging.WARNING)
    count = scrub_folders_for_upload(sys.argv[1:] or ["."], secrets_from_env(os.environ))
    # Never the values: only how many files changed.
    print(f"Masked the password and secret answers in {count} file(s).")
