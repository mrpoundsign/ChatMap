#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$ROOT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

TARGET="${1:-all}"
BIN_DIR="$REPO_ROOT/build/bin"
WASM_OUT="$BIN_DIR/towncrier-chatmap.wasm"

run_lint() {
    echo "==> Checking code modernizations (go fix --diff)..."
    local diff_output
    if ! diff_output=$(go fix --diff ./... 2>&1); then
        echo "$diff_output"
        echo "Error: run 'go fix ./...' to apply unfixed modernizations."
        exit 1
    fi
    if [ -n "$diff_output" ]; then
        echo "$diff_output"
        echo "Error: run 'go fix ./...' to apply unfixed modernizations."
        exit 1
    fi
    echo "go fix --diff clean"

    echo "==> Vetting WASM build target..."
    GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 go vet ./cmd/chatmap-plugin

    echo "==> Running golangci-lint-v2..."
    golangci-lint-v2 run ./...
    echo "Lint passed"
}

run_test() {
    echo "==> Running unit & race tests..."
    go test -race -count=1 ./...
    echo "Tests passed"
}

build_wasm() {
    echo "==> Building $WASM_OUT..."
    mkdir -p "$BIN_DIR"
    GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 \
        go build -trimpath -buildmode=c-shared -ldflags="-s -w" \
        -o "$WASM_OUT" ./cmd/chatmap-plugin
    echo "Built $WASM_OUT"
}

case "$TARGET" in
    wasm)
        build_wasm
        ;;
    lint)
        run_lint
        ;;
    test)
        run_test
        ;;
    all)
        run_lint
        run_test
        build_wasm
        ;;
    clean)
        rm -f "$WASM_OUT"
        ;;
    *)
        echo "Usage: ./build.sh [all|wasm|lint|test|clean]"
        exit 1
        ;;
esac
