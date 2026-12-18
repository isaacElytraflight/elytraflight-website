#!/usr/bin/env bash
# Print one function/method body by name, with line numbers. Replaces find.sh + a guessed read range.
#   bash tools/skilltree-content/show.sh <file> <name> [max_lines]
# Finds the first line that declares <name> (function name(, const name = ..., name(args) {, name: function),
# then prints through the first later line that starts with the same indent followed by }.
# Default cap 120 lines; the output says "[truncated ...]" when it hits the cap. Use read_file only when editing.
# A read of more than 150 lines warns on stderr and still prints. Callers that
# parse stdout are unchanged. Narrow the symbol or pass a smaller third argument.
set -eu
[[ $# -ge 2 ]] || { echo "usage: show.sh <file> <name> [max_lines]" >&2; exit 2; }
file=$1; name=$2; cap=${3:-120}
awk -v name="$name" -v cap="$cap" '
  BEGIN { pat = "(function[ \t*]+" name "[ \t]*\\(|(const|let|var)[ \t]+" name "[ \t]*=|^[ \t]*(async[ \t]+)?" name "[ \t]*\\([^)]*\\)[ \t]*\\{|^[ \t]*" name "[ \t]*:[ \t]*(async[ \t]+)?(function|\\())" }
  !on && $0 ~ pat { on = 1; match($0, /^[ \t]*/); ind = substr($0, 1, RLENGTH); start = NR }
  on {
    printf "%d\t%s\n", NR, $0; n++
    if (NR == start && $0 ~ /\}[;,)]*[ \t]*$/) exit
    if (NR > start && index($0, ind "}") == 1 && substr($0, length(ind) + 1, 1) == "}") exit
    if (n >= cap) { print "[truncated at " cap " lines; call again with a larger third argument]"; exit }
  }
  END {
    if (on && n + 0 > 150) print "show.sh: warning: read " n " lines of " name " from " FILENAME "; pass a narrower symbol or a smaller line range" > "/dev/stderr"
    if (!on) { print "show.sh: no declaration of " name " in " FILENAME > "/dev/stderr"; exit 1 }
  }
' "$file"
