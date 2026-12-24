//go:build wasm

package main

import "runtime/debug"

func init() {
	// Keep Go's GC aggressive well below TownCrier's 128 MiB WASM linear-memory cap.
	debug.SetMemoryLimit(96 << 20)
}
