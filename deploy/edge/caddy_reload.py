"""Reload Caddy so that a request which outlives us can always be told apart from one that ended.

`docker exec` ending (timeout, kill) says nothing about the command it started inside the container. So the command
holds a lock there while it works, and only runs if its number is still the allowed one. quiesce() takes that lock and
changes the number: after it, no earlier request is running and none that has not begun yet can begin.
"""
import secrets

import shared_proxy as proxy
from site_rules import Refused

FOLDER = "/tmp/masar-edge"
# A restarted Caddy has no old requests. This tells its runs apart.
RUN_ID = 'run="$(cat /proc/sys/kernel/random/boot_id) $(awk \'{print $22}\' /proc/1/stat)"\n'
# The lock is inherited by `caddy reload`, so it stays held if only the shell dies. "running" outlives both:
# a request that died before it could say how it ended.
RELOAD = RUN_ID + '''mkdir -p "$1" && exec 9>"$1/lock" && flock 9 || exit 70
[ "$(cat "$1/allowed")" = "$2" ] || exit 75
echo "$run" >"$1/running" || exit 70
caddy reload --adapter caddyfile --config "$3"
code=$?
rm -f "$1/running"
exit $code
'''
QUIESCE = RUN_ID + '''mkdir -p "$1" && exec 9>"$1/lock" || exit 70
flock -n 9 || { echo busy; exit 0; }
if [ -e "$1/running" ] && [ "$(cat "$1/running")" = "$run" ]; then echo lost; exit 0; fi
rm -f "$1/running" && echo "$2" >"$1/allowed" && echo quiet
'''
REASONS = {
    "busy": "an earlier reload is still running inside the Caddy container. Wait and repeat",
    "lost": "an earlier reload died inside the Caddy container and its outcome cannot be known. "
            "Restart Caddy in a planned window (docker restart), then repeat",
}


class ReloadUnknown(Refused):
    """Nobody can say yet what an earlier reload will do. The journal must stay."""


def quiesce():
    """Returns the number the next reload must carry, or raises while an earlier one could still land."""
    number = secrets.token_hex(8)
    answer = proxy.in_proxy("sh", "-c", QUIESCE, "sh", FOLDER, number).strip()
    if answer != "quiet":
        raise ReloadUnknown(REASONS.get(answer, "cannot tell whether an earlier reload ended"))
    return number


def reload():
    proxy.in_proxy("sh", "-c", RELOAD, "sh", FOLDER, quiesce(), proxy.CONTAINER_CADDYFILE)
