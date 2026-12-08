#!/bin/sh
# Needs: pip install ziglang
cd "$(dirname "$0")" || exit 1
python3 -m ziglang rc /:auto-includes gnu app.rc app.res &&
python3 -m ziglang cc -target x86_64-windows-gnu -O2 -s -municode -Wl,--subsystem,windows main.c app.res \
  -o "../RL Career Quick Games.exe" -luser32 -lkernel32
rm -f app.res
