package main

import (
	"log"

	"github.com/mrpoundsign/ChatMap/integrations/towncrier-plugin/internal/plugin"
	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
)

func init() {
	pluginsdk.Register(plugin.New())
}

func main() {
	if err := pluginsdk.Run(); err != nil {
		log.Fatal(err)
	}
}
