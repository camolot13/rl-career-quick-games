"""RL Career Quick Games: end the match but leave Rocket League running.

Asks RLBot to stop the match. That closes the bots and sends the game back to
its menu, while RLBotServer stays up for the next match.
Exit code 0: sent. Anything else: the Hub closes the game the way it always does.
"""
import sys
import time

from rlbot.interface import SocketRelay
from rlbot.utils.gateway import find_server_process
from rlbot.utils.os_detector import RLBOT_SERVER_NAME


def main():
    process, port = find_server_process(RLBOT_SERVER_NAME)
    if process is None:
        return 3
    relay = SocketRelay("")
    relay.connect(wants_match_communications=False, wants_ball_predictions=False,
                  close_between_matches=False, rlbot_server_port=port)
    relay.stop_match(shutdown_server=False)
    time.sleep(0.5)  # let the server pass it on before this connection goes
    try:
        relay.disconnect()
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
