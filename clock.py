"""RL Career Quick Games: set the match clock to 3:00 at the first kickoff.

Started by hook.js with the Hub's own Python once a career match has loaded.
It joins RLBot as a watcher, asks Rocket League to change the clock, checks in
the next game packets that it really changed, writes one log line and leaves.
If it cannot change the clock the match simply stays five minutes long.
"""
import sys
import time

from rlbot import flat
from rlbot.interface import MsgHandlingResult, SocketRelay
from rlbot.utils import fill_desired_game_state
from rlbot.utils.gateway import find_server_process
from rlbot.utils.os_detector import RLBOT_SERVER_NAME

TARGET = 180
GIVE_UP_AFTER = 120  # seconds
COMMANDS = (
    "Set GameEvent_Soccar_TA GameTimeRemaining {t}",
    "Set TAGame.GameEvent_Soccar_TA GameTimeRemaining {t}",
)
PLAYING = {flat.MatchPhase.Countdown, flat.MatchPhase.Kickoff, flat.MatchPhase.Active}


class Clock:
    """Decides what to send. Kept apart from the network so it can be tested."""

    def __init__(self, now):
        self.started = now
        self.last_try = -10.0
        self.tries = 0
        self.seen = None

    def step(self, info, now):
        """-> ('send', command) | ('done', message) | None"""
        left = info.game_time_remaining
        if now - self.started > GIVE_UP_AFTER:
            return "done", f"gave up, clock still at {left:.0f}s after {self.tries} tries"
        if info.is_unlimited_time or info.is_overtime:
            return "done", "not a timed game, left alone"
        if info.match_phase not in PLAYING:
            return None
        if self.tries and left <= TARGET + 0.5:
            return "done", f"clock set to {left:.0f}s (was {self.seen:.0f}s, try {self.tries})"
        if left <= TARGET + 0.5:
            return "done", f"clock already at {left:.0f}s"
        # Too late to be the start of the game: do not cut a match short half way.
        if left < 270:
            return "done", f"joined late at {left:.0f}s, left alone"
        if now - self.last_try < 1.0:
            return None
        self.seen = left
        self.last_try = now
        command = COMMANDS[self.tries % len(COMMANDS)].format(t=TARGET)
        self.tries += 1
        return "send", command


def main():
    log_path = sys.argv[1] if len(sys.argv) > 1 else "quick-games-clock.log"

    def log(text):
        with open(log_path, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + text + "\n")

    relay = None
    try:
        process, port = find_server_process(RLBOT_SERVER_NAME)
        if process is None:
            log("RLBotServer was not found")
            return
        relay = SocketRelay("")
        clock = Clock(time.monotonic())
        latest = []
        relay.packet_handlers.append(latest.append)
        relay.connect(wants_match_communications=False, wants_ball_predictions=False,
                      close_between_matches=True, rlbot_server_port=port)
        relay.send_msg(flat.InitComplete())
        while True:
            if relay.handle_incoming_messages(blocking=True) == MsgHandlingResult.TERMINATED:
                log(f"the match ended first, after {clock.tries} tries")
                return
            if not latest:
                continue
            packet = latest[-1]
            latest.clear()
            action = clock.step(packet.match_info, time.monotonic())
            if action is None:
                continue
            kind, value = action
            if kind == "done":
                log(value)
                return
            relay.send_msg(fill_desired_game_state(commands=[value]))
    except Exception as exc:  # never disturb the match
        log(f"stopped: {exc!r}")
    finally:
        try:
            if relay is not None and relay.is_connected:
                relay.disconnect()
        except Exception:
            pass


if __name__ == "__main__":
    main()
