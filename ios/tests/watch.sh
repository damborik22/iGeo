#!/bin/sh
# Runs beside the simulator on GitHub's Mac: a program in it that eats all the
# memory takes the whole machine down, and the log with it. So such a program is
# stopped, after noting in $1 what it was doing.
LIMIT=2000000       # kB
n=0
while sleep 1; do
  ps -Ao rss=,pid=,pcpu=,comm= -m | head -40 | grep -E 'CoreSimulator|iGeo' | while read -r rss pid cpu name; do
    [ "$rss" -gt $LIMIT ] || break
    { echo "TOO MUCH MEMORY: $((rss / 1000)) MB, $name"
      perl -e 'alarm shift; exec @ARGV' 40 sample "$pid" 1 -mayDie -file /dev/stdout 2>&1 | head -150 | cut -c1-220; } >> "$1"
    kill -9 "$pid"
  done
  n=$((n + 1))
  [ $((n % 15)) != 0 ] || { date +%T; ps -Ao rss=,pcpu=,comm= -m | head -4; ps -Ao pcpu=,rss=,comm= -r | head -3; } | awk '{ print substr($0, 1, 24) "…" substr($0, length > 70 ? length - 45 : 25) }' >> "$1"
done
