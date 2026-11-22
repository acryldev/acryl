#!/bin/sh
# Run a command with a fresh scratch HOME (HOME, CFFIXED_USER_HOME, ACRYL_HOME under _testfield/ebspike/homes/<name>), and check the real shell
# profiles are unchanged afterwards (Electrobun's Hutch once appended to the real ~/.zshrc); a changed profile is restored from the copy at once.
#   scratch.sh <name> <command...>
set -u
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
name=$1; shift
REAL=/Users/musichen
mkdir -p "$E/rc-backup"
for f in .zshrc .bashrc .zprofile .profile; do [ -f "$REAL/$f" ] && cp -p "$REAL/$f" "$E/rc-backup/$f"; done
before=$(shasum "$REAL/.zshrc" "$REAL/.bashrc" "$REAL/.zprofile" "$REAL/.profile" 2>/dev/null)
H="$E/homes/$name"
mkdir -p "$H"
HOME="$H" CFFIXED_USER_HOME="$H" ACRYL_HOME="$H/.acryl" HUTCH_HOME="$H/.hutch" "$@"
code=$?
after=$(shasum "$REAL/.zshrc" "$REAL/.bashrc" "$REAL/.zprofile" "$REAL/.profile" 2>/dev/null)
if [ "$before" != "$after" ]; then
  echo "scratch.sh: REAL PROFILE CHANGED, restoring" >&2
  for f in .zshrc .bashrc .zprofile .profile; do [ -f "$E/rc-backup/$f" ] && cp -p "$E/rc-backup/$f" "$REAL/$f"; done
fi
exit $code
