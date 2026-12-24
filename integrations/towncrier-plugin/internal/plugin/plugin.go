// Package plugin implements the ChatMap TownCrier plugin for live viewer check-ins,
// chat commands, and privacy-delayed milestone announcements.
package plugin

import (
	"fmt"
	"slices"
	"strings"
	"sync"

	"github.com/mrpoundsign/ChatMap/integrations/towncrier-plugin/internal/chatmap"
	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

const (
	// PluginUUID uniquely identifies the ChatMap TownCrier plugin.
	PluginUUID = "com.github.mrpoundsign.towncrier.chatmap"
	// PluginVersion identifies the plugin semantic version.
	PluginVersion = "0.1.0"

	milestoneTimerID          = "poll_milestones"
	defaultServerURL          = "http://127.0.0.1:8787"
	defaultCheckinCommand     = "!checkin"
	defaultMapCommand         = "!map"
	defaultMilestonePlatforms = "twitch,youtube,kick"
	defaultMilestonePollSec   = 20
	minMilestonePollSec       = 10
	maxMilestonePollSec       = 300
	milestoneCursorKVKey      = "milestone_cursor"
)

type pluginConfig struct {
	serverURL              string
	botAPIKey              string
	autoCheckin            bool
	autoStartSession       bool
	enableCheckinCommand   bool
	checkinCommand         string
	enableMapCommand       bool
	mapCommand             string
	replyOnCheckin         bool
	replyOnAutoCheckin     bool
	ignoreBots             bool
	ignoreBroadcaster      bool
	pollMilestones         bool
	milestonePollSeconds   int
	announceMilestonesChat bool
	milestoneChatPlatforms []string
	speakMilestonesTTS     bool
	milestoneTTSPrefix     string
}

func defaultPluginConfig() pluginConfig {
	return pluginConfig{
		serverURL:              defaultServerURL,
		autoCheckin:            true,
		autoStartSession:       true,
		enableCheckinCommand:   true,
		checkinCommand:         defaultCheckinCommand,
		enableMapCommand:       true,
		mapCommand:             defaultMapCommand,
		replyOnCheckin:         true,
		replyOnAutoCheckin:     false,
		ignoreBots:             true,
		ignoreBroadcaster:      false,
		pollMilestones:         true,
		milestonePollSeconds:   defaultMilestonePollSec,
		announceMilestonesChat: true,
		milestoneChatPlatforms: parseChatPlatforms(defaultMilestonePlatforms),
		speakMilestonesTTS:     true,
		milestoneTTSPrefix:     "",
	}
}

func configFromSettings(settings *pluginv1.SettingsMap) pluginConfig {
	cfg := defaultPluginConfig()
	if settings == nil {
		return cfg
	}

	if u := strings.TrimSpace(pluginsdk.GetSettingString(settings, "server_url", defaultServerURL)); u != "" {
		cfg.serverURL = strings.TrimRight(u, "/")
	}
	cfg.botAPIKey = strings.TrimSpace(pluginsdk.GetSettingString(settings, "bot_api_key", ""))

	cfg.autoCheckin = pluginsdk.GetSettingBool(settings, "auto_checkin", cfg.autoCheckin)
	cfg.autoStartSession = pluginsdk.GetSettingBool(settings, "auto_start_session", cfg.autoStartSession)
	cfg.enableCheckinCommand = pluginsdk.GetSettingBool(settings, "enable_checkin_command", cfg.enableCheckinCommand)
	if cmd := normalizeCommandToken(pluginsdk.GetSettingString(settings, "checkin_command", defaultCheckinCommand)); cmd != "" {
		cfg.checkinCommand = cmd
	}
	cfg.enableMapCommand = pluginsdk.GetSettingBool(settings, "enable_map_command", cfg.enableMapCommand)
	if cmd := normalizeCommandToken(pluginsdk.GetSettingString(settings, "map_command", defaultMapCommand)); cmd != "" {
		cfg.mapCommand = cmd
	}
	cfg.replyOnCheckin = pluginsdk.GetSettingBool(settings, "reply_on_checkin", cfg.replyOnCheckin)
	cfg.replyOnAutoCheckin = pluginsdk.GetSettingBool(settings, "reply_on_auto_checkin", cfg.replyOnAutoCheckin)
	cfg.ignoreBots = pluginsdk.GetSettingBool(settings, "ignore_bots", cfg.ignoreBots)
	cfg.ignoreBroadcaster = pluginsdk.GetSettingBool(settings, "ignore_broadcaster", cfg.ignoreBroadcaster)

	cfg.pollMilestones = pluginsdk.GetSettingBool(settings, "poll_milestones", cfg.pollMilestones)
	pollSec := int(pluginsdk.GetSettingNumber(settings, "milestone_poll_seconds", float64(defaultMilestonePollSec)))
	if pollSec < minMilestonePollSec {
		pollSec = minMilestonePollSec
	} else if pollSec > maxMilestonePollSec {
		pollSec = maxMilestonePollSec
	}
	cfg.milestonePollSeconds = pollSec

	cfg.announceMilestonesChat = pluginsdk.GetSettingBool(settings, "announce_milestones_chat", cfg.announceMilestonesChat)
	cfg.milestoneChatPlatforms = parseChatPlatforms(pluginsdk.GetSettingString(settings, "milestone_chat_platforms", defaultMilestonePlatforms))
	cfg.speakMilestonesTTS = pluginsdk.GetSettingBool(settings, "speak_milestones_tts", cfg.speakMilestonesTTS)
	cfg.milestoneTTSPrefix = strings.TrimSpace(pluginsdk.GetSettingString(settings, "milestone_tts_prefix", ""))

	return cfg
}

// ChatMapPlugin integrates TownCrier chat, events, and TTS with a ChatMap server.
type ChatMapPlugin struct {
	pluginsdk.BasePlugin

	mu   sync.RWMutex
	host *pluginsdk.Host
	cfg  pluginConfig
}

// New constructs a ChatMapPlugin with default configuration.
func New() *ChatMapPlugin {
	return &ChatMapPlugin{
		cfg: defaultPluginConfig(),
	}
}

// Manifest declares ChatMap's TownCrier capabilities, permissions, settings, commands, actions, and triggers.
func (p *ChatMapPlugin) Manifest() *pluginv1.Manifest {
	strVal := func(s string) *pluginv1.SettingValue {
		return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_StringVal{StringVal: s}}
	}
	numVal := func(n float64) *pluginv1.SettingValue {
		return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_NumberVal{NumberVal: n}}
	}
	boolVal := func(b bool) *pluginv1.SettingValue {
		return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_BoolVal{BoolVal: b}}
	}
	btnVal := func(label string) *pluginv1.SettingValue {
		return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_ButtonVal{ButtonVal: &pluginv1.ButtonValue{Label: label}}}
	}

	return &pluginv1.Manifest{
		Uuid:                 PluginUUID,
		Name:                 "ChatMap",
		Version:              PluginVersion,
		Author:               "mrpoundsign",
		Description:          "Automatic viewer check-ins across Twitch, YouTube, Kick, and TikTok Live plus !checkin / !map chat commands and delayed milestone announcements.",
		ApiVersion:           &pluginv1.ProtocolVersion{Major: 1, Minor: 6, Patch: 0, MinHostMinor: 3},
		RequiredCapabilities: []string{"core.v1", "events.v1", "kv.v1", "http.v1", "tts.v1", "bot.chat.v1", "bot.actions.v1", "bot.events.v1"},
		SubscribedEvents:     []string{"message"},
		Permissions: &pluginv1.Permissions{
			ReadEvents: true,
			SendChat:   true,
			SpeakTts:   true,
			KvStorage:  true,
			RunActions: true,
			AllowedHosts: []string{
				"127.0.0.1:*",
				"localhost:*",
				"*.mrpoundsign.com",
				"mrpoundsign.com",
				"*.workers.dev",
				"*.pages.dev",
				"*.home.arpa:*",
				"*.home.arpa",
				"*.local:*",
				"*.local",
			},
		},
		GlobalSettingsSchema: []*pluginv1.SettingField{
			{
				Key:          "server_url",
				Label:        "ChatMap Server URL",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT,
				Section:      "Connection",
				DefaultValue: strVal(defaultServerURL),
				Placeholder:  "https://chatmap.mrpoundsign.com",
				Required:     true,
				Help:         "Primary ChatMap server URL. Custom hosts outside localhost / mrpoundsign.com / workers.dev / .local / .home.arpa must be added to manifest allowed_hosts.",
			},
			{
				Key:         "bot_api_key",
				Label:       "Bot API Key",
				Type:        pluginv1.SettingFieldType_SETTING_FIELD_TYPE_PASSWORD,
				Section:     "Connection",
				Placeholder: "Paste key from Streamer Dashboard -> Bot & Overlay",
				Required:    true,
				Help:        "Per-streamer Bearer token from your ChatMap dashboard. Stored securely in the OS keyring.",
			},
			{
				Key:     "status",
				Label:   "Connection & Session Status",
				Type:    pluginv1.SettingFieldType_SETTING_FIELD_TYPE_INFO,
				Section: "Connection",
			},
			{
				Key:          "test_connection",
				Label:        "Test Connection & Fetch Stats",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON,
				Section:      "Connection",
				DefaultValue: btnVal("Test Connection & Fetch Stats"),
			},
			{
				Key:          "start_session",
				Label:        "Start Live Session",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON,
				Section:      "Connection",
				DefaultValue: btnVal("Start Live Session"),
			},
			{
				Key:          "end_session",
				Label:        "End Live Session",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON,
				Section:      "Connection",
				DefaultValue: btnVal("End Live Session"),
			},
			{
				Key:          "auto_checkin",
				Label:        "Passive Auto Check-In When Viewers Chat",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Check-In & Commands",
				DefaultValue: boolVal(true),
				Help:         "Silently checks in opted-in viewers once per live stream on Twitch, YouTube, Kick, and TikTok Live (no chat reply is ever sent to TikTok).",
			},
			{
				Key:          "auto_start_session",
				Label:        "Auto-Start Live Session on First Check-In",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Check-In & Commands",
				DefaultValue: boolVal(true),
				Help:         "Automatically opens a Today's Stream session in ChatMap if none is currently live.",
			},
			{
				Key:          "enable_checkin_command",
				Label:        "Enable Check-In Chat Command",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Check-In & Commands",
				DefaultValue: boolVal(true),
			},
			{
				Key:          "checkin_command",
				Label:        "Check-In Command Trigger",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT,
				Section:      "Check-In & Commands",
				DefaultValue: strVal(defaultCheckinCommand),
				Placeholder:  "!checkin",
			},
			{
				Key:          "enable_map_command",
				Label:        "Enable Map Link Chat Command",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Check-In & Commands",
				DefaultValue: boolVal(true),
			},
			{
				Key:          "map_command",
				Label:        "Map Command Trigger",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT,
				Section:      "Check-In & Commands",
				DefaultValue: strVal(defaultMapCommand),
				Placeholder:  "!map",
			},
			{
				Key:          "reply_on_checkin",
				Label:        "Reply in Chat for !checkin Command",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Check-In & Commands",
				DefaultValue: boolVal(true),
				Help:         "Posts the privacy-safe confirmation or join link in Twitch, YouTube, or Kick chat. Never sends to TikTok.",
			},
			{
				Key:          "reply_on_auto_checkin",
				Label:        "Reply in Chat on Passive Auto Check-In",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Check-In & Commands",
				DefaultValue: boolVal(false),
				Help:         "Optional greeting on first passive check-in per stream (still skipped on TikTok).",
			},
			{
				Key:          "ignore_bots",
				Label:        "Ignore Known Bots & Ignored Viewers",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Check-In & Commands",
				DefaultValue: boolVal(true),
			},
			{
				Key:          "ignore_broadcaster",
				Label:        "Ignore Broadcaster Messages",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Check-In & Commands",
				DefaultValue: boolVal(false),
			},
			{
				Key:          "poll_milestones",
				Label:        "Poll Delayed Country / State Milestones",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Milestones & Alerts",
				DefaultValue: boolVal(true),
			},
			{
				Key:          "milestone_poll_seconds",
				Label:        "Milestone Poll Interval (Seconds)",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER,
				Section:      "Milestones & Alerts",
				DefaultValue: numVal(defaultMilestonePollSec),
				MinValue:     minMilestonePollSec,
				MaxValue:     maxMilestonePollSec,
				Step:         5,
			},
			{
				Key:          "announce_milestones_chat",
				Label:        "Announce Milestones in Chat",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Milestones & Alerts",
				DefaultValue: boolVal(true),
			},
			{
				Key:          "milestone_chat_platforms",
				Label:        "Milestone Chat Platforms",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT,
				Section:      "Milestones & Alerts",
				DefaultValue: strVal(defaultMilestonePlatforms),
				Placeholder:  "twitch,youtube,kick",
				Help:         "Comma-separated platforms to announce unlocked milestones on (TikTok is always excluded).",
			},
			{
				Key:          "speak_milestones_tts",
				Label:        "Speak Milestones via TownCrier TTS",
				Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
				Section:      "Milestones & Alerts",
				DefaultValue: boolVal(true),
			},
			{
				Key:         "milestone_tts_prefix",
				Label:       "Optional Milestone TTS Prefix",
				Type:        pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT,
				Section:     "Milestones & Alerts",
				Placeholder: "Map milestone!",
			},
		},
		Commands: []*pluginv1.CommandDescriptor{
			{
				Id:          "checkin",
				Command:     defaultCheckinCommand,
				Description: "Check viewer into Today's Stream on ChatMap without disclosing location",
				ConsumeTts:  true,
			},
			{
				Id:          "map",
				Command:     defaultMapCommand,
				Description: "Post your ChatMap join/map link and live stats in chat",
				ConsumeTts:  true,
			},
		},
		Actions: []*pluginv1.ActionDescriptor{
			{
				Id:          "start_session",
				Name:        "Start Live Session",
				Category:    "ChatMap",
				Description: "Start or resume a Today's Stream check-in session on ChatMap.",
				ParamsSchema: []*pluginv1.SettingField{
					{
						Key:         "title",
						Label:       "Stream Title",
						Type:        pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT,
						Placeholder: "Optional session title",
					},
					{
						Key:          "force_new",
						Label:        "Force New Session",
						Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL,
						DefaultValue: boolVal(false),
					},
				},
			},
			{
				Id:          "end_session",
				Name:        "End Live Session",
				Category:    "ChatMap",
				Description: "Close the currently active Today's Stream check-in session on ChatMap.",
			},
			{
				Id:          "checkin_user",
				Name:        "Check In Viewer",
				Category:    "ChatMap",
				Description: "Check a viewer into Today's Stream by platform and handle.",
				ParamsSchema: []*pluginv1.SettingField{
					{
						Key:          "platform",
						Label:        "Platform",
						Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT,
						DefaultValue: strVal("twitch"),
						Options: []*pluginv1.SelectOption{
							{Label: "Twitch", Value: "twitch"},
							{Label: "YouTube", Value: "youtube"},
							{Label: "TikTok", Value: "tiktok"},
							{Label: "Kick", Value: "kick"},
						},
					},
					{
						Key:      "handle",
						Label:    "Viewer Handle",
						Type:     pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT,
						Required: true,
					},
					{
						Key:          "source",
						Label:        "Source",
						Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT,
						DefaultValue: strVal("command"),
						Options: []*pluginv1.SelectOption{
							{Label: "Command (!checkin)", Value: "command"},
							{Label: "Passive Auto Chat", Value: "auto_chat"},
						},
					},
				},
			},
			{
				Id:          "post_map_link",
				Name:        "Post Map Link & Stats",
				Category:    "ChatMap",
				Description: "Fetch live stats and post the ChatMap join/map link to chat (Twitch/YouTube/Kick).",
				ParamsSchema: []*pluginv1.SettingField{
					{
						Key:          "platform",
						Label:        "Platform",
						Type:         pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT,
						DefaultValue: strVal("twitch"),
						Options: []*pluginv1.SelectOption{
							{Label: "Twitch", Value: "twitch"},
							{Label: "YouTube", Value: "youtube"},
							{Label: "Kick", Value: "kick"},
						},
					},
				},
			},
			{
				Id:          "poll_milestones",
				Name:        "Poll Milestones Now",
				Category:    "ChatMap",
				Description: "Immediately fetch any newly visible ChatMap country/state milestones.",
			},
		},
		Triggers: []*pluginv1.TriggerDescriptor{
			{
				Id:          "viewer_checked_in",
				Name:        "Viewer Checked In",
				Category:    "ChatMap",
				Description: "Fires when a registered viewer completes a first check-in for the active stream.",
			},
			{
				Id:          "milestone_unlocked",
				Name:        "Milestone Unlocked",
				Category:    "ChatMap",
				Description: "Fires when a privacy-delayed country or state milestone becomes visible.",
			},
		},
	}
}

// Init stores the host reference, loads global settings, and starts milestone polling if configured.
func (p *ChatMapPlugin) Init(h *pluginsdk.Host) error {
	p.mu.Lock()
	p.host = h
	p.mu.Unlock()

	if h == nil {
		return nil
	}

	settings, err := h.GetGlobalSettings()
	if err == nil {
		p.applySettings(settings)
	}
	p.syncMilestoneTimer(h)
	h.Logf("ChatMap plugin initialized (v%s)", PluginVersion)
	return nil
}

// OnGlobalSettings updates cached configuration and reconciles the milestone polling timer.
func (p *ChatMapPlugin) OnGlobalSettings(settings *pluginv1.SettingsMap) error {
	p.applySettings(settings)
	p.syncMilestoneTimer(p.getHost())
	return nil
}

// Shutdown releases plugin state on unload; the host tears down active timers automatically.
func (p *ChatMapPlugin) Shutdown() error {
	p.mu.Lock()
	p.host = nil
	p.mu.Unlock()
	return nil
}

// OnEvent processes incoming chat messages for !checkin, !map, and passive auto-check-in.
func (p *ChatMapPlugin) OnEvent(ev *pluginv1.StreamEvent) error {
	if ev == nil || ev.GetKind() != "message" {
		return nil
	}
	h := p.getHost()
	if h == nil {
		return nil
	}

	cfg := p.getConfig()
	platform := normalizePlatform(ev.GetPlatform())
	if platform == "" {
		return nil
	}
	if cfg.ignoreBots && ev.GetIsBotSignal() {
		return nil
	}
	if cfg.ignoreBroadcaster && hasRole(ev.GetRoles(), "broadcaster") {
		return nil
	}

	text := strings.TrimSpace(ev.GetText())
	if text == "" {
		return nil
	}

	firstToken := firstCommandToken(text)
	if cfg.enableMapCommand && firstToken == cfg.mapCommand {
		return p.handleMapCommand(h, cfg, platform, ev)
	}

	handle := resolveHandle(ev)
	if len(handle) < 2 {
		return nil
	}

	if cfg.enableCheckinCommand && firstToken == cfg.checkinCommand {
		return p.handleCheckinCommand(h, cfg, platform, handle, ev)
	}

	if cfg.autoCheckin {
		return p.handleAutoCheckin(h, cfg, platform, handle, ev)
	}
	return nil
}

// OnTimer handles periodic ChatMap milestone polling.
func (p *ChatMapPlugin) OnTimer(timerID, _ string) error {
	if timerID != milestoneTimerID {
		return nil
	}
	h := p.getHost()
	if h == nil {
		return nil
	}
	_, err := p.pollAndAnnounceMilestones(h, p.getConfig())
	return err
}

// OnConfigAction handles interactive buttons on the ChatMap plugin Settings form.
func (p *ChatMapPlugin) OnConfigAction(actionKey string, settings *pluginv1.SettingsMap) error {
	h := p.getHost()
	if h == nil {
		return nil
	}
	if settings == nil {
		var err error
		settings, err = h.GetGlobalSettings()
		if err != nil {
			return err
		}
	}
	p.applySettings(settings)
	p.syncMilestoneTimer(h)

	cfg := p.getConfig()
	client, err := chatmap.NewClient(h, cfg.serverURL, cfg.botAPIKey)
	if err != nil {
		p.saveStatus(h, settings, "Configuration required: "+err.Error())
		return err
	}

	switch actionKey {
	case "test_connection":
		stats, callErr := client.GetStats()
		if callErr != nil {
			p.saveStatus(h, settings, "Connection failed: "+callErr.Error())
			return callErr
		}
		p.saveStatus(h, settings, formatStatsSummary(stats))
		return nil

	case "start_session":
		res, callErr := client.StartSession("", false)
		if callErr != nil {
			p.saveStatus(h, settings, "Start session failed: "+callErr.Error())
			return callErr
		}
		title := "Live stream"
		if res.Session != nil && strings.TrimSpace(res.Session.Title) != "" {
			title = res.Session.Title
		}
		if res.AlreadyLive {
			p.saveStatus(h, settings, "Session already live: "+title)
		} else {
			p.saveStatus(h, settings, "Started live session: "+title)
		}
		return nil

	case "end_session":
		res, callErr := client.EndSession()
		if callErr != nil {
			p.saveStatus(h, settings, "End session failed: "+callErr.Error())
			return callErr
		}
		checkins := 0
		countries := 0
		if res.Session != nil {
			checkins = res.Session.Checkins
			countries = res.Session.Countries
		}
		p.saveStatus(h, settings, fmt.Sprintf("Ended live session (%d check-ins across %d countries)", checkins, countries))
		return nil

	default:
		return fmt.Errorf("unknown action %q", actionKey)
	}
}

// RunAction executes TownCrier bot actions exposed by ChatMap.
func (p *ChatMapPlugin) RunAction(req *pluginv1.RunActionRequest) (*pluginv1.RunActionResponse, error) {
	if req == nil {
		return nil, &pluginsdk.APIError{
			Code:    pluginv1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT,
			Message: "nil RunActionRequest",
		}
	}
	h := p.getHost()
	if h == nil {
		return nil, &pluginsdk.APIError{
			Code:    pluginv1.ErrorCode_ERROR_CODE_HOST_NOT_READY,
			Message: "plugin host not initialized",
		}
	}

	cfg := p.getConfig()
	client, err := chatmap.NewClient(h, cfg.serverURL, cfg.botAPIKey)
	if err != nil {
		return nil, err
	}

	outArgs := pluginsdk.EnsureActionArgs(req.GetArgs())

	switch strings.TrimSpace(req.GetActionId()) {
	case "start_session":
		title := pluginsdk.GetArgString(outArgs, "title", pluginsdk.GetArgString(outArgs, "stream_title", ""))
		forceNew := getArgBool(outArgs, "force_new", false)
		res, callErr := client.StartSession(title, forceNew)
		if callErr != nil {
			return nil, callErr
		}
		pluginsdk.SetArgBool(outArgs, "ok", res.OK)
		pluginsdk.SetArgBool(outArgs, "already_live", res.AlreadyLive)
		if res.Session != nil {
			pluginsdk.SetArgString(outArgs, "session_id", res.Session.ID)
		}
		return &pluginv1.RunActionResponse{ContinueChain: true, UpdatedArgs: outArgs}, nil

	case "end_session":
		res, callErr := client.EndSession()
		if callErr != nil {
			return nil, callErr
		}
		pluginsdk.SetArgBool(outArgs, "ok", res.OK)
		if res.Session != nil {
			pluginsdk.SetArgString(outArgs, "session_id", res.Session.ID)
			pluginsdk.SetArgInt(outArgs, "checkins", int64(res.Session.Checkins))
		}
		return &pluginv1.RunActionResponse{ContinueChain: true, UpdatedArgs: outArgs}, nil

	case "checkin_user":
		platform := normalizePlatform(pluginsdk.GetArgString(outArgs, "platform", "twitch"))
		handle := cleanHandle(pluginsdk.GetArgString(outArgs, "handle", pluginsdk.GetArgString(outArgs, "user", "")))
		source := strings.TrimSpace(pluginsdk.GetArgString(outArgs, "source", "command"))
		if source != "auto_chat" {
			source = "command"
		}
		if platform == "" || len(handle) < 2 {
			return nil, &pluginsdk.APIError{
				Code:    pluginv1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT,
				Message: "checkin_user requires a valid platform and handle",
			}
		}
		res, callErr := p.checkInWithAutoStart(client, cfg, platform, handle, source, "")
		if callErr != nil {
			return nil, callErr
		}
		pluginsdk.SetArgBool(outArgs, "ok", res.OK)
		pluginsdk.SetArgString(outArgs, "status", res.Status)
		pluginsdk.SetArgString(outArgs, "reply", res.Reply)
		pluginsdk.SetArgString(outArgs, "join_url", res.JoinURL)
		if res.Status == "checked_in" {
			p.emitViewerCheckedIn(h, platform, handle, source, res)
		}
		return &pluginv1.RunActionResponse{ContinueChain: true, UpdatedArgs: outArgs}, nil

	case "post_map_link":
		platform := normalizePlatform(pluginsdk.GetArgString(outArgs, "platform", "twitch"))
		if platform == "" {
			platform = "twitch"
		}
		stats, callErr := client.GetStats()
		if callErr != nil {
			return nil, callErr
		}
		msg := formatMapChatMessage(stats)
		pluginsdk.SetArgBool(outArgs, "ok", true)
		pluginsdk.SetArgString(outArgs, "map_url", stats.MapURL)
		pluginsdk.SetArgString(outArgs, "join_url", stats.JoinURL)
		pluginsdk.SetArgString(outArgs, "reply", msg)
		if platformAllowsChat(platform) && msg != "" {
			if sendErr := h.SendChat(&pluginv1.SendChatRequest{
				Platform: platform,
				Text:     msg,
			}); sendErr != nil {
				return nil, sendErr
			}
		}
		return &pluginv1.RunActionResponse{ContinueChain: true, UpdatedArgs: outArgs}, nil

	case "poll_milestones":
		count, callErr := p.pollAndAnnounceMilestones(h, cfg)
		if callErr != nil {
			return nil, callErr
		}
		pluginsdk.SetArgBool(outArgs, "ok", true)
		pluginsdk.SetArgInt(outArgs, "count", int64(count))
		return &pluginv1.RunActionResponse{ContinueChain: true, UpdatedArgs: outArgs}, nil

	default:
		return nil, &pluginsdk.APIError{
			Code:    pluginv1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT,
			Message: fmt.Sprintf("unknown action %q", req.GetActionId()),
		}
	}
}

func (p *ChatMapPlugin) handleMapCommand(h *pluginsdk.Host, cfg pluginConfig, platform string, ev *pluginv1.StreamEvent) error {
	if !platformAllowsChat(platform) {
		return nil
	}
	client, err := chatmap.NewClient(h, cfg.serverURL, cfg.botAPIKey)
	if err != nil {
		return nil
	}
	stats, err := client.GetStats()
	if err != nil {
		h.Log(pluginv1.LogLevel_LOG_LEVEL_WARN, "ChatMap !map failed: "+err.Error())
		return err
	}
	msg := formatMapChatMessage(stats)
	if msg == "" {
		return nil
	}
	return h.SendChat(&pluginv1.SendChatRequest{
		Platform:         platform,
		Channel:          ev.GetChannel(),
		Text:             msg,
		ReplyToMessageId: ev.GetId(),
	})
}

func (p *ChatMapPlugin) handleCheckinCommand(h *pluginsdk.Host, cfg pluginConfig, platform, handle string, ev *pluginv1.StreamEvent) error {
	client, err := chatmap.NewClient(h, cfg.serverURL, cfg.botAPIKey)
	if err != nil {
		return nil
	}
	res, err := p.checkInWithAutoStart(client, cfg, platform, handle, "command", ev.GetStreamTitle())
	if err != nil {
		h.Log(pluginv1.LogLevel_LOG_LEVEL_WARN, "ChatMap !checkin failed: "+err.Error())
		return err
	}

	switch res.Status {
	case "checked_in":
		_ = h.KVSet(seenCheckinKey(ev.GetStreamId(), platform, handle), []byte("1"))
		p.emitViewerCheckedIn(h, platform, handle, "command", res)
	case "already_checked_in", "skipped_opt_out", "unregistered":
		_ = h.KVSet(seenCheckinKey(ev.GetStreamId(), platform, handle), []byte("1"))
	}

	if cfg.replyOnCheckin && platformAllowsChat(platform) && strings.TrimSpace(res.Reply) != "" {
		return h.SendChat(&pluginv1.SendChatRequest{
			Platform:         platform,
			Channel:          ev.GetChannel(),
			Text:             res.Reply,
			ReplyToMessageId: ev.GetId(),
		})
	}
	return nil
}

func (p *ChatMapPlugin) handleAutoCheckin(h *pluginsdk.Host, cfg pluginConfig, platform, handle string, ev *pluginv1.StreamEvent) error {
	seenKey := seenCheckinKey(ev.GetStreamId(), platform, handle)
	if _, found, kvErr := h.KVGet(seenKey); kvErr == nil && found {
		return nil
	}

	client, err := chatmap.NewClient(h, cfg.serverURL, cfg.botAPIKey)
	if err != nil {
		return nil
	}
	res, err := p.checkInWithAutoStart(client, cfg, platform, handle, "auto_chat", ev.GetStreamTitle())
	if err != nil {
		h.Log(pluginv1.LogLevel_LOG_LEVEL_WARN, "ChatMap auto check-in failed: "+err.Error())
		return err
	}

	switch res.Status {
	case "checked_in":
		_ = h.KVSet(seenKey, []byte("1"))
		p.emitViewerCheckedIn(h, platform, handle, "auto_chat", res)
		if cfg.replyOnAutoCheckin && platformAllowsChat(platform) && strings.TrimSpace(res.Reply) != "" {
			return h.SendChat(&pluginv1.SendChatRequest{
				Platform:         platform,
				Channel:          ev.GetChannel(),
				Text:             res.Reply,
				ReplyToMessageId: ev.GetId(),
			})
		}
	case "already_checked_in", "skipped_opt_out", "unregistered":
		_ = h.KVSet(seenKey, []byte("1"))
	}
	return nil
}

func (p *ChatMapPlugin) checkInWithAutoStart(
	client *chatmap.Client,
	cfg pluginConfig,
	platform, handle, source, streamTitle string,
) (*chatmap.CheckInResponse, error) {
	res, err := client.CheckIn(platform, handle, source)
	if err != nil {
		return nil, err
	}
	if res.Status == "no_live_session" && cfg.autoStartSession {
		if _, startErr := client.StartSession(streamTitle, false); startErr == nil {
			retryRes, retryErr := client.CheckIn(platform, handle, source)
			if retryErr == nil {
				return retryRes, nil
			}
			return nil, retryErr
		}
	}
	return res, nil
}

func (p *ChatMapPlugin) pollAndAnnounceMilestones(h *pluginsdk.Host, cfg pluginConfig) (int, error) {
	if h == nil || !cfg.pollMilestones {
		return 0, nil
	}
	client, err := chatmap.NewClient(h, cfg.serverURL, cfg.botAPIKey)
	if err != nil {
		return 0, nil
	}

	cursor := ""
	if rawCursor, found, kvErr := h.KVGet(milestoneCursorKVKey); kvErr == nil && found {
		cursor = strings.TrimSpace(string(rawCursor))
	}

	resp, err := client.GetMilestones(cursor)
	if err != nil {
		h.Log(pluginv1.LogLevel_LOG_LEVEL_WARN, "ChatMap milestone poll failed: "+err.Error())
		return 0, err
	}

	announced := 0
	for _, m := range resp.Milestones {
		if m.ID == "" {
			continue
		}
		seenKey := "ms:" + m.ID
		if _, found, kvErr := h.KVGet(seenKey); kvErr == nil && found {
			continue
		}
		_ = h.KVSet(seenKey, []byte("1"))
		announced++

		msg := strings.TrimSpace(m.ChatMessage)
		if msg == "" {
			msg = strings.TrimSpace(m.Label)
		}

		args := pluginsdk.EnsureActionArgs(nil)
		pluginsdk.SetArgString(args, "id", m.ID)
		pluginsdk.SetArgString(args, "kind", m.Kind)
		pluginsdk.SetArgString(args, "label", m.Label)
		pluginsdk.SetArgString(args, "detail", m.Detail)
		pluginsdk.SetArgString(args, "chat_message", msg)
		_ = h.EmitTrigger("milestone_unlocked", args)

		if cfg.announceMilestonesChat && msg != "" {
			for _, plat := range cfg.milestoneChatPlatforms {
				if !platformAllowsChat(plat) {
					continue
				}
				if sendErr := h.SendChat(&pluginv1.SendChatRequest{
					Platform: plat,
					Text:     msg,
				}); sendErr != nil {
					h.Log(pluginv1.LogLevel_LOG_LEVEL_WARN, fmt.Sprintf("ChatMap milestone chat (%s) failed: %v", plat, sendErr))
				}
			}
		}

		if cfg.speakMilestonesTTS && msg != "" {
			spoken := msg
			if cfg.milestoneTTSPrefix != "" {
				spoken = cfg.milestoneTTSPrefix + " " + msg
			}
			if speakErr := h.Speak(spoken, "", 0, 0, "ChatMap"); speakErr != nil {
				h.Log(pluginv1.LogLevel_LOG_LEVEL_WARN, "ChatMap milestone TTS failed: "+speakErr.Error())
			}
		}
	}

	if nextCursor := strings.TrimSpace(resp.ServerTime); nextCursor != "" {
		_ = h.KVSet(milestoneCursorKVKey, []byte(nextCursor))
	}
	return announced, nil
}

func (p *ChatMapPlugin) emitViewerCheckedIn(h *pluginsdk.Host, platform, handle, source string, res *chatmap.CheckInResponse) {
	args := pluginsdk.EnsureActionArgs(nil)
	pluginsdk.SetArgString(args, "platform", platform)
	pluginsdk.SetArgString(args, "handle", handle)
	pluginsdk.SetArgString(args, "source", source)
	if res != nil && res.Unlocked != nil {
		pluginsdk.SetArgString(args, "unlocked_country", res.Unlocked.NewCountry)
		pluginsdk.SetArgString(args, "unlocked_state", res.Unlocked.NewState)
	}
	_ = h.EmitTrigger("viewer_checked_in", args)
}

func (p *ChatMapPlugin) applySettings(settings *pluginv1.SettingsMap) {
	cfg := configFromSettings(settings)
	p.mu.Lock()
	p.cfg = cfg
	p.mu.Unlock()
}

func (p *ChatMapPlugin) syncMilestoneTimer(h *pluginsdk.Host) {
	if h == nil {
		return
	}
	cfg := p.getConfig()
	if !cfg.pollMilestones || strings.TrimSpace(cfg.botAPIKey) == "" || strings.TrimSpace(cfg.serverURL) == "" {
		_ = h.SetTimer(milestoneTimerID, "", 0)
		return
	}
	_ = h.SetTimer(milestoneTimerID, "", uint32(cfg.milestonePollSeconds*1000))
}

func (p *ChatMapPlugin) saveStatus(h *pluginsdk.Host, settings *pluginv1.SettingsMap, msg string) {
	updated := pluginsdk.SetSettingInfo(settings, "status", msg, false)
	_ = h.SaveGlobalSettings(updated)
}

func (p *ChatMapPlugin) getHost() *pluginsdk.Host {
	p.mu.RLock()
	h := p.host
	p.mu.RUnlock()
	return h
}

func (p *ChatMapPlugin) getConfig() pluginConfig {
	p.mu.RLock()
	cfg := p.cfg
	p.mu.RUnlock()
	return cfg
}

func normalizePlatform(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "twitch", "youtube", "tiktok", "kick":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return ""
	}
}

// platformAllowsChat enforces that outbound chat is never sent to TikTok Live.
func platformAllowsChat(platform string) bool {
	switch platform {
	case "twitch", "youtube", "kick":
		return true
	default:
		return false
	}
}

func parseChatPlatforms(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		plat := normalizePlatform(part)
		if platformAllowsChat(plat) && !slices.Contains(out, plat) {
			out = append(out, plat)
		}
	}
	return out
}

func normalizeCommandToken(raw string) string {
	fields := strings.Fields(strings.ToLower(strings.TrimSpace(raw)))
	if len(fields) == 0 {
		return ""
	}
	return fields[0]
}

func firstCommandToken(text string) string {
	fields := strings.Fields(strings.ToLower(strings.TrimSpace(text)))
	if len(fields) == 0 {
		return ""
	}
	return fields[0]
}

func cleanHandle(raw string) string {
	return strings.ToLower(strings.TrimPrefix(strings.TrimSpace(raw), "@"))
}

func resolveHandle(ev *pluginv1.StreamEvent) string {
	if u := cleanHandle(ev.GetUserName()); u != "" {
		return u
	}
	return cleanHandle(ev.GetDisplayName())
}

func hasRole(roles []string, target string) bool {
	for _, role := range roles {
		if strings.EqualFold(strings.TrimSpace(role), target) {
			return true
		}
	}
	return false
}

func seenCheckinKey(streamID, platform, handle string) string {
	sess := strings.TrimSpace(streamID)
	if sess == "" {
		sess = "default"
	}
	return fmt.Sprintf("seen:%s:%s:%s", sess, platform, handle)
}

func formatStatsSummary(stats *chatmap.StatsResponse) string {
	if stats == nil {
		return "Connected"
	}
	if stats.Today != nil {
		return fmt.Sprintf("%s: %d live check-ins (%d countries) | %d all-time viewers",
			stats.MapTitle, stats.Today.Checkins, stats.Today.Countries, stats.AllTime.Viewers)
	}
	return fmt.Sprintf("%s: %d all-time viewers across %d countries (no active live session)",
		stats.MapTitle, stats.AllTime.Viewers, stats.AllTime.Countries)
}

func formatMapChatMessage(stats *chatmap.StatsResponse) string {
	if stats == nil {
		return ""
	}
	title := strings.TrimSpace(stats.MapTitle)
	if title == "" {
		title = "Community Map"
	}
	link := strings.TrimSpace(stats.JoinURL)
	if link == "" {
		link = strings.TrimSpace(stats.MapURL)
	}
	if stats.Today != nil && stats.Today.Checkins > 0 {
		if link != "" {
			return fmt.Sprintf("%s: %d checked in today across %d countries (%d all-time)! Add yourself: %s",
				title, stats.Today.Checkins, stats.Today.Countries, stats.AllTime.Viewers, link)
		}
		return fmt.Sprintf("%s: %d checked in today across %d countries (%d all-time)!",
			title, stats.Today.Checkins, stats.Today.Countries, stats.AllTime.Viewers)
	}
	if link != "" {
		return fmt.Sprintf("%s has %d viewers across %d countries! Add yourself: %s",
			title, stats.AllTime.Viewers, stats.AllTime.Countries, link)
	}
	return fmt.Sprintf("%s has %d viewers across %d countries!",
		title, stats.AllTime.Viewers, stats.AllTime.Countries)
}

func getArgBool(a *pluginv1.ActionArgs, key string, fallback bool) bool {
	if a == nil || a.Args == nil {
		return fallback
	}
	val, ok := a.Args[key]
	if !ok || val == nil {
		return fallback
	}
	switch k := val.Kind.(type) {
	case *pluginv1.ActionValue_BoolVal:
		return k.BoolVal
	case *pluginv1.ActionValue_StringVal:
		switch strings.ToLower(strings.TrimSpace(k.StringVal)) {
		case "true", "1", "yes":
			return true
		case "false", "0", "no":
			return false
		}
	case *pluginv1.ActionValue_IntVal:
		return k.IntVal != 0
	}
	return fallback
}
