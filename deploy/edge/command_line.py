"""Usage:

  edge_site.py list
  edge_site.py check   <domain> <file>   validate only, nothing is written
  edge_site.py add     <domain> <file>   write the file, reload, verify, or restore the previous state
  edge_site.py remove  <domain>
  edge_site.py verify  <domain>          an installed site answers over HTTPS on every host
  edge_site.py recover                   undo an operation that was cut short (or close it, if it had been confirmed)

Exit codes: 0 done, 1 refused or failed, 3 the site is installed but HTTPS is not proven yet (certificate pending).
"""
import argparse
from pathlib import Path
import signal

import shared_proxy as proxy
import site_rules as rules

EXIT_PENDING = 3


def parse(argv):
    parser = argparse.ArgumentParser(prog="edge_site.py", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="mode", required=True)
    commands.add_parser("list")
    commands.add_parser("recover")
    for mode in ("check", "add"):
        command = commands.add_parser(mode)
        command.add_argument("name")
        command.add_argument("file", type=Path)
    for mode in ("remove", "verify"):
        commands.add_parser(mode).add_argument("name")
    return parser.parse_args(argv)


def report(name, note):
    """Installed is not the same as proven: a script must be able to tell them apart."""
    pending = note.startswith(proxy.PENDING)
    print(f"SITE {'INSTALLED, NOT PROVEN' if pending else 'ACTIVE'} {name}, {note}")
    return EXIT_PENDING if pending else 0


def ignore_signals():
    for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(number, signal.SIG_IGN)


def interrupted(_signal, _frame):
    raise InterruptedError("interrupted")


def describe(error):
    return str(error) if isinstance(error, rules.Refused) else type(error).__name__
