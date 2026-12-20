#!/bin/sh
# ./p <args> is src-dev/platy <args>: compiles platy (Go caches, so it's
# quick when nothing changed), then runs it. ./p --help lists the commands.
set -e
here=$(dirname "$0")
go build -C "$here/src-dev" -o platy .
exec "$here/src-dev/platy" "$@"
