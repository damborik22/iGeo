#!/bin/sh
# Runs beside the simulator on GitHub's Mac: a program in it that eats all the
# memory freezes the whole machine, and the log is lost with it. So such a
# program is stopped, after noting in $1 what it was doing.
# (top shows the whole use; the RSS of ps leaves out what is compressed or swapped.)
LIMIT=2500          # MB
n=0
while sleep 4; do
  top -l 1 -n 7 -o mem -stats pid,mem,cmprs,cpu,command | tail -7 > top.txt
  [ $((n % 4)) != 0 ] || { date -u "+%T $(sysctl -n vm.swapusage) $(df -m /System/Volumes/Data | awk 'END { print "disk free: " $4 " MB" }')"; cat top.txt; } >> "$1"
  n=$((n + 1))
  echo "$(date -u +%T) $(awk '/SimRender|iGeo/ { print $5, $2 }' top.txt | xargs)" >> "$1"
  while read -r pid mem _; do
    case $mem in *G*) mem=$((${mem%%G*} * 1024 + 1)) ;; *M*) mem=${mem%%M*} ;; *) continue ;; esac
    [ "$mem" -gt $LIMIT ] || continue
    name=$(ps -o comm= -p "$pid")
    case $name in *CoreSimulator*|*iGeo*) ;; *) continue ;; esac
    { echo "TOO MUCH MEMORY: $mem MB, $name"
      perl -e 'alarm shift; exec @ARGV' 40 sample "$pid" 1 -mayDie -file /dev/stdout 2>&1 | head -150 | cut -c1-220; } >> "$1"
    kill -9 "$pid"
  done < top.txt
done
