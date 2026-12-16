#!/bin/bash

# core/utils/echo.sh: ask_yes_no, the one yes/no question every terminal menu asks.
# Answers come on stdin (core/const.sh leaves TEST_RUNNING at 0), so the real prompt reads
# them. Every call gets a stdin of its own: none may wait on the terminal.

# Runs ask_yes_no with $1 as everything typed; prints "yes" or "no".
ayn_answer() {
	local typed="$1"
	shift
	if printf '%b' "$typed" | ask_yes_no "$@" >/dev/null 2>&1; then
		echo yes
	else
		echo no
	fi
}

assert_eq "yes" "$(ayn_answer 'y\n' "Go?")" "y is yes"
assert_eq "yes" "$(ayn_answer 'YES\n' "Go?")" "YES is yes"
assert_eq "yes" "$(ayn_answer 'Yes\n' "Go?")" "Yes is yes"
assert_eq "no" "$(ayn_answer 'n\n' "Go?" y)" "n is no, whatever the default"
assert_eq "no" "$(ayn_answer 'No\n' "Go?" y)" "No is no"

assert_eq "no" "$(ayn_answer '\n' "Go?")" "Enter is no by default"
assert_eq "yes" "$(ayn_answer '\n' "Go?" y)" "Enter is yes when the default is y"
assert_eq "no" "$(ayn_answer '\n' "Go?" maybe)" "an unknown default counts as no"

assert_eq "yes" "$(ayn_answer 'yolo\nyes\n' "Go?")" "an unclear answer asks again"
ayn_out=$(printf 'yolo\nn\n' | ask_yes_no "Go?" 2>/dev/null)
assert_contains "$ayn_out" "Please answer y or n." "and says what it takes"

assert_eq "no" "$(ayn_answer '' "Go?")" "closed stdin ends with the default, no loop"
assert_eq "yes" "$(ayn_answer '' "Go?" y)" "closed stdin with default y is yes"

# The Web UI's CLI never sees a prompt: it gets the default, even with an answer waiting.
ayn_web() {
	printf 'y\n' | (CLI_NONINTERACTIVE=1 && ask_yes_no "$@") >/dev/null 2>&1
}
assert_false "Web UI: default no, the waiting y is not read" ayn_web "Go?"
assert_true "Web UI: default yes" ayn_web "Go?" y
assert_true "no question is not an unbound-variable error" ask_yes_no "" y </dev/null

unset -f ayn_answer ayn_web
unset ayn_out
