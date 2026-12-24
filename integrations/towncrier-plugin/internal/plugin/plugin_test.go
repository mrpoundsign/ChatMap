package plugin

import (
	"encoding/json"
	"net"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

type testHostHarness struct {
	t        *testing.T
	conn     net.Conn
	writeMu  sync.Mutex
	mu       sync.Mutex
	nextID   uint64
	settings *pluginv1.SettingsMap
	kv       map[string][]byte
	httpFn   func(req *pluginv1.HTTPRequest) *pluginv1.HTTPResponse
	chats    []*pluginv1.SendChatRequest
	speaks   []*pluginv1.SpeakRequest
	triggers []*pluginv1.EmitTriggerRequest
	timers   []*pluginv1.SetTimerRequest
	httpReqs []*pluginv1.HTTPRequest
	pending  map[uint64]chan *pluginv1.PluginEnvelope
	doneCh   chan struct{}
}

func startPluginHarness(
	t *testing.T,
	p *ChatMapPlugin,
	settings *pluginv1.SettingsMap,
	httpFn func(req *pluginv1.HTTPRequest) *pluginv1.HTTPResponse,
) *testHostHarness {
	t.Helper()
	hostConn, plugConn := net.Pipe()
	h := &testHostHarness{
		t:        t,
		conn:     hostConn,
		settings: settings,
		kv:       make(map[string][]byte),
		httpFn:   httpFn,
		pending:  make(map[uint64]chan *pluginv1.PluginEnvelope),
		doneCh:   make(chan struct{}),
	}

	go func() {
		_ = pluginsdk.ServeConn(plugConn, p)
	}()

	go func() {
		defer close(h.doneCh)
		for {
			var env pluginv1.PluginEnvelope
			if err := pluginsdk.ReadFrame(hostConn, &env); err != nil {
				return
			}
			switch pay := env.Payload.(type) {
			case *pluginv1.PluginEnvelope_Ack,
				*pluginv1.PluginEnvelope_Manifest,
				*pluginv1.PluginEnvelope_RunActionResponse:
				h.mu.Lock()
				ch := h.pending[env.GetRequestId()]
				delete(h.pending, env.GetRequestId())
				h.mu.Unlock()
				if ch != nil {
					ch <- &env
				}
			default:
				var resp *pluginv1.HostCallResponse
				switch req := pay.(type) {
				case *pluginv1.PluginEnvelope_GetGlobalSettings:
					h.mu.Lock()
					s := h.settings
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{
						Ok: true,
						Result: &pluginv1.HostCallResponse_GlobalSettings{
							GlobalSettings: &pluginv1.GetGlobalSettingsResponse{Settings: s},
						},
					}
				case *pluginv1.PluginEnvelope_SaveGlobalSettings:
					h.mu.Lock()
					h.settings = req.SaveGlobalSettings.GetSettings()
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{Ok: true}
				case *pluginv1.PluginEnvelope_KvGet:
					h.mu.Lock()
					val, ok := h.kv[req.KvGet.GetKey()]
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{
						Ok:     true,
						Result: &pluginv1.HostCallResponse_KvGet{KvGet: &pluginv1.KVGetResponse{Found: ok, Value: val}},
					}
				case *pluginv1.PluginEnvelope_KvSet:
					h.mu.Lock()
					h.kv[req.KvSet.GetKey()] = req.KvSet.GetValue()
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{Ok: true}
				case *pluginv1.PluginEnvelope_KvDelete:
					h.mu.Lock()
					delete(h.kv, req.KvDelete.GetKey())
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{Ok: true}
				case *pluginv1.PluginEnvelope_HttpRequest:
					h.mu.Lock()
					h.httpReqs = append(h.httpReqs, req.HttpRequest)
					fn := h.httpFn
					h.mu.Unlock()
					var httpResp *pluginv1.HTTPResponse
					if fn != nil {
						httpResp = fn(req.HttpRequest)
					} else {
						httpResp = &pluginv1.HTTPResponse{Status: http.StatusOK}
					}
					resp = &pluginv1.HostCallResponse{
						Ok:     true,
						Result: &pluginv1.HostCallResponse_HttpResponse{HttpResponse: httpResp},
					}
				case *pluginv1.PluginEnvelope_SendChat:
					h.mu.Lock()
					h.chats = append(h.chats, req.SendChat)
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{Ok: true}
				case *pluginv1.PluginEnvelope_Speak:
					h.mu.Lock()
					h.speaks = append(h.speaks, req.Speak)
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{Ok: true}
				case *pluginv1.PluginEnvelope_EmitTrigger:
					h.mu.Lock()
					h.triggers = append(h.triggers, req.EmitTrigger)
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{Ok: true}
				case *pluginv1.PluginEnvelope_SetTimer:
					h.mu.Lock()
					h.timers = append(h.timers, req.SetTimer)
					h.mu.Unlock()
					resp = &pluginv1.HostCallResponse{Ok: true}
				default:
					resp = &pluginv1.HostCallResponse{Ok: true}
				}
				h.writeMu.Lock()
				_ = pluginsdk.WriteFrame(hostConn, &pluginv1.HostEnvelope{
					RequestId: env.GetRequestId(),
					Payload:   &pluginv1.HostEnvelope_HostCallResponse{HostCallResponse: resp},
				})
				h.writeMu.Unlock()
			}
		}
	}()

	t.Cleanup(func() {
		_ = hostConn.Close()
		<-h.doneCh
	})
	return h
}

func (h *testHostHarness) send(env *pluginv1.HostEnvelope) *pluginv1.PluginEnvelope {
	h.t.Helper()
	h.mu.Lock()
	h.nextID++
	id := h.nextID
	env.RequestId = id
	ch := make(chan *pluginv1.PluginEnvelope, 1)
	h.pending[id] = ch
	h.mu.Unlock()

	h.writeMu.Lock()
	require.NoError(h.t, pluginsdk.WriteFrame(h.conn, env))
	h.writeMu.Unlock()

	select {
	case resp := <-ch:
		return resp
	case <-time.After(3 * time.Second):
		h.t.Fatalf("timeout waiting for plugin response to %T", env.Payload)
		return nil
	}
}

func (h *testHostHarness) initPlugin() {
	resp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_Init{
			Init: &pluginv1.InitRequest{
				HostApiVersion: &pluginv1.ProtocolVersion{Major: 1, Minor: 6, Patch: 0},
			},
		},
	})
	require.True(h.t, resp.GetAck().GetOk(), "init ack error: %+v", resp.GetAck().GetError())
}

func baseTestSettings() *pluginv1.SettingsMap {
	s := pluginsdk.EnsureSettingsMap(nil)
	pluginsdk.SetSettingString(s, "server_url", "http://127.0.0.1:8787")
	pluginsdk.SetSettingString(s, "bot_api_key", "cm_test_secret")
	return s
}

func TestManifestMetadataAndPermissions(t *testing.T) {
	p := New()
	m := p.Manifest()
	require.Equal(t, PluginUUID, m.GetUuid())
	require.Equal(t, "ChatMap", m.GetName())
	require.Contains(t, m.GetSubscribedEvents(), "message")
	require.True(t, m.GetPermissions().GetReadEvents())
	require.True(t, m.GetPermissions().GetSendChat())
	require.True(t, m.GetPermissions().GetSpeakTts())
	require.True(t, m.GetPermissions().GetKvStorage())
	require.True(t, m.GetPermissions().GetRunActions())
	require.Contains(t, m.GetPermissions().GetAllowedHosts(), "127.0.0.1:*")
	require.Contains(t, m.GetPermissions().GetAllowedHosts(), "*.mrpoundsign.com")
	require.Len(t, m.GetCommands(), 2)
	require.Len(t, m.GetActions(), 5)
	require.Len(t, m.GetTriggers(), 2)
}

func TestInitTimerAndShutdown(t *testing.T) {
	p := New()
	h := startPluginHarness(t, p, baseTestSettings(), nil)
	h.initPlugin()

	h.mu.Lock()
	require.NotEmpty(t, h.timers)
	require.Equal(t, milestoneTimerID, h.timers[0].GetTimerId())
	require.Equal(t, uint32(20000), h.timers[0].GetIntervalMs())
	h.mu.Unlock()

	updated := baseTestSettings()
	pluginsdk.SetSettingBool(updated, "poll_milestones", false)
	resp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_OnGlobalSettings{
			OnGlobalSettings: &pluginv1.OnGlobalSettingsRequest{Settings: updated},
		},
	})
	require.True(t, resp.GetAck().GetOk())

	h.mu.Lock()
	lastTimer := h.timers[len(h.timers)-1]
	h.mu.Unlock()
	require.Equal(t, uint32(0), lastTimer.GetIntervalMs())

	resp = h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_Shutdown{Shutdown: &pluginv1.ShutdownRequest{}},
	})
	require.True(t, resp.GetAck().GetOk())
}

func TestManualCheckinWithAutoStartAndReply(t *testing.T) {
	p := New()
	attempts := 0
	h := startPluginHarness(t, p, baseTestSettings(), func(req *pluginv1.HTTPRequest) *pluginv1.HTTPResponse {
		switch {
		case strings.HasSuffix(req.GetUrl(), "/api/bot/checkin"):
			attempts++
			if attempts == 1 {
				return &pluginv1.HTTPResponse{
					Status: http.StatusOK,
					Body:   []byte(`{"ok":false,"status":"no_live_session","reply":null}`),
				}
			}
			return &pluginv1.HTTPResponse{
				Status: http.StatusOK,
				Body:   []byte(`{"ok":true,"status":"checked_in","reply":"Welcome back, cozy_fan! You're checked in to Cozy Map!","unlocked":{"newCountry":"Canada","newState":null,"delaySeconds":30}}`),
			}
		case strings.HasSuffix(req.GetUrl(), "/api/bot/session/start"):
			return &pluginv1.HTTPResponse{
				Status: http.StatusCreated,
				Body:   []byte(`{"ok":true,"alreadyLive":false,"session":{"id":"sess1","title":"Cozy Stream"}}`),
			}
		default:
			return &pluginv1.HTTPResponse{Status: http.StatusNotFound}
		}
	})
	h.initPlugin()

	resp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_OnEvent{
			OnEvent: &pluginv1.OnEventRequest{
				Event: &pluginv1.OnEventRequest_StreamEvent{
					StreamEvent: &pluginv1.StreamEvent{
						Id:          "msg-1",
						Platform:    "twitch",
						Channel:     "#cozy_stream",
						StreamId:    "stream-101",
						StreamTitle: "Cozy Stream",
						Kind:        "message",
						UserName:    "cozy_fan",
						Text:        "!checkin",
					},
				},
			},
		},
	})
	require.True(t, resp.GetAck().GetOk())

	h.mu.Lock()
	defer h.mu.Unlock()
	require.Len(t, h.httpReqs, 3)
	require.Equal(t, 2, attempts)
	require.Len(t, h.chats, 1)
	require.Equal(t, "twitch", h.chats[0].GetPlatform())
	require.Equal(t, "msg-1", h.chats[0].GetReplyToMessageId())
	require.Contains(t, h.chats[0].GetText(), "checked in to Cozy Map")
	require.Len(t, h.triggers, 1)
	require.Equal(t, "viewer_checked_in", h.triggers[0].GetTriggerId())
}

func TestPassiveAutoCheckinTikTokNeverChatsAndDedupes(t *testing.T) {
	p := New()
	settings := baseTestSettings()
	pluginsdk.SetSettingBool(settings, "reply_on_auto_checkin", true)

	h := startPluginHarness(t, p, settings, func(req *pluginv1.HTTPRequest) *pluginv1.HTTPResponse {
		require.True(t, strings.HasSuffix(req.GetUrl(), "/api/bot/checkin"))
		var body map[string]string
		require.NoError(t, json.Unmarshal(req.GetBody(), &body))
		require.Equal(t, "tiktok", body["platform"])
		require.Equal(t, "tt_viewer", body["handle"])
		require.Equal(t, "auto_chat", body["source"])
		return &pluginv1.HTTPResponse{
			Status: http.StatusOK,
			Body:   []byte(`{"ok":true,"status":"checked_in","reply":"Should never be sent on TikTok"}`),
		}
	})
	h.initPlugin()

	for i := range 2 {
		resp := h.send(&pluginv1.HostEnvelope{
			Payload: &pluginv1.HostEnvelope_OnEvent{
				OnEvent: &pluginv1.OnEventRequest{
					Event: &pluginv1.OnEventRequest_StreamEvent{
						StreamEvent: &pluginv1.StreamEvent{
							Id:       string(rune('a' + i)),
							Platform: "tiktok",
							StreamId: "tt-live-42",
							Kind:     "message",
							UserName: "@tt_viewer",
							Text:     "hello from chat!",
						},
					},
				},
			},
		})
		require.True(t, resp.GetAck().GetOk())
	}

	h.mu.Lock()
	defer h.mu.Unlock()
	require.Len(t, h.httpReqs, 1, "second message from same viewer in same stream must use KV dedupe")
	require.Empty(t, h.chats, "plugin must NEVER send outbound chat to TikTok Live")
	require.Len(t, h.triggers, 1)
	require.Equal(t, "viewer_checked_in", h.triggers[0].GetTriggerId())
}

func TestMapCommandYouTubeAndTikTok(t *testing.T) {
	p := New()
	h := startPluginHarness(t, p, baseTestSettings(), func(req *pluginv1.HTTPRequest) *pluginv1.HTTPResponse {
		require.True(t, strings.HasSuffix(req.GetUrl(), "/api/bot/stats"))
		return &pluginv1.HTTPResponse{
			Status: http.StatusOK,
			Body:   []byte(`{"slug":"cozy","mapTitle":"Cozy Map","mapUrl":"https://chatmap.mrpoundsign.com/m/cozy","joinUrl":"https://chatmap.mrpoundsign.com/m/cozy/join","allTime":{"viewers":55,"countries":12,"states":18},"today":{"checkins":10,"countries":5,"states":4}}`),
		}
	})
	h.initPlugin()

	// YouTube receives reply
	resp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_OnEvent{
			OnEvent: &pluginv1.OnEventRequest{
				Event: &pluginv1.OnEventRequest_StreamEvent{
					StreamEvent: &pluginv1.StreamEvent{
						Id:       "yt-1",
						Platform: "youtube",
						Kind:     "message",
						UserName: "ytfan",
						Text:     "!MAP",
					},
				},
			},
		},
	})
	require.True(t, resp.GetAck().GetOk())

	// TikTok sends nothing and doesn't even hit stats
	resp = h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_OnEvent{
			OnEvent: &pluginv1.OnEventRequest{
				Event: &pluginv1.OnEventRequest_StreamEvent{
					StreamEvent: &pluginv1.StreamEvent{
						Id:       "tt-1",
						Platform: "tiktok",
						Kind:     "message",
						UserName: "ttfan",
						Text:     "!map",
					},
				},
			},
		},
	})
	require.True(t, resp.GetAck().GetOk())

	h.mu.Lock()
	defer h.mu.Unlock()
	require.Len(t, h.httpReqs, 1)
	require.Len(t, h.chats, 1)
	require.Equal(t, "youtube", h.chats[0].GetPlatform())
	require.Contains(t, h.chats[0].GetText(), "https://chatmap.mrpoundsign.com/m/cozy/join")
}

func TestMilestonePollingAndDeduplication(t *testing.T) {
	p := New()
	settings := baseTestSettings()
	pluginsdk.SetSettingString(settings, "milestone_chat_platforms", "twitch, tiktok, kick")
	pluginsdk.SetSettingString(settings, "milestone_tts_prefix", "Map milestone!")

	h := startPluginHarness(t, p, settings, func(req *pluginv1.HTTPRequest) *pluginv1.HTTPResponse {
		require.Contains(t, req.GetUrl(), "/api/bot/milestones")
		return &pluginv1.HTTPResponse{
			Status: http.StatusOK,
			Body:   []byte(`{"milestones":[{"id":"ms-1","kind":"new_country","label":"Today's stream reached Japan!","detail":"5 countries checked in today","chatMessage":"Today's stream reached Japan! (5 countries checked in today)"}],"serverTime":"2026-12-18T19:00:00Z"}`),
		}
	})
	h.initPlugin()

	// Fire timer twice; ms-1 should only announce once and second call should pass ?since= cursor.
	for range 2 {
		resp := h.send(&pluginv1.HostEnvelope{
			Payload: &pluginv1.HostEnvelope_OnTimer{
				OnTimer: &pluginv1.OnTimerRequest{TimerId: milestoneTimerID},
			},
		})
		require.True(t, resp.GetAck().GetOk())
	}

	h.mu.Lock()
	defer h.mu.Unlock()
	require.Len(t, h.httpReqs, 2)
	require.Contains(t, h.httpReqs[1].GetUrl(), "since=2026-12-18T19%3A00%3A00Z")
	require.Len(t, h.triggers, 1)
	require.Equal(t, "milestone_unlocked", h.triggers[0].GetTriggerId())
	require.Len(t, h.speaks, 1)
	require.Equal(t, "Map milestone! Today's stream reached Japan! (5 countries checked in today)", h.speaks[0].GetText())
	require.Len(t, h.chats, 2, "must announce on twitch and kick only, excluding tiktok")
	require.Equal(t, "twitch", h.chats[0].GetPlatform())
	require.Equal(t, "kick", h.chats[1].GetPlatform())
}

func TestConfigActionsAndBotActions(t *testing.T) {
	p := New()
	h := startPluginHarness(t, p, baseTestSettings(), func(req *pluginv1.HTTPRequest) *pluginv1.HTTPResponse {
		switch {
		case strings.HasSuffix(req.GetUrl(), "/api/bot/stats"):
			return &pluginv1.HTTPResponse{
				Status: http.StatusOK,
				Body:   []byte(`{"slug":"cozy","mapTitle":"Cozy Map","mapUrl":"http://127.0.0.1:8787/m/cozy","joinUrl":"http://127.0.0.1:8787/m/cozy/join","allTime":{"viewers":15,"countries":3,"states":4},"today":null}`),
			}
		case strings.HasSuffix(req.GetUrl(), "/api/bot/session/start"):
			return &pluginv1.HTTPResponse{
				Status: http.StatusCreated,
				Body:   []byte(`{"ok":true,"alreadyLive":false,"session":{"id":"s99","title":"Evening Stream","checkins":0,"countries":0}}`),
			}
		case strings.HasSuffix(req.GetUrl(), "/api/bot/session/end"):
			return &pluginv1.HTTPResponse{
				Status: http.StatusOK,
				Body:   []byte(`{"ok":true,"session":{"id":"s99","title":"Evening Stream","checkins":7,"countries":3}}`),
			}
		case strings.HasSuffix(req.GetUrl(), "/api/bot/checkin"):
			return &pluginv1.HTTPResponse{
				Status: http.StatusOK,
				Body:   []byte(`{"ok":true,"status":"checked_in","reply":"Welcome back, bob!"}`),
			}
		default:
			return &pluginv1.HTTPResponse{Status: http.StatusNotFound}
		}
	})
	h.initPlugin()

	cfgResp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_OnConfigAction{
			OnConfigAction: &pluginv1.OnConfigActionRequest{
				ActionKey: "test_connection",
				Settings:  baseTestSettings(),
			},
		},
	})
	require.True(t, cfgResp.GetAck().GetOk())

	h.mu.Lock()
	statusField := h.settings.GetValues()["status"].GetInfoVal().GetText()
	h.mu.Unlock()
	require.Contains(t, statusField, "Cozy Map: 15 all-time viewers")

	startResp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_RunAction{
			RunAction: &pluginv1.RunActionRequest{
				ActionId: "start_session",
				Args:     pluginsdk.SetArgString(nil, "title", "Evening Stream"),
			},
		},
	})
	require.True(t, startResp.GetRunActionResponse().GetContinueChain())
	require.Equal(t, "s99", pluginsdk.GetArgString(startResp.GetRunActionResponse().GetUpdatedArgs(), "session_id", ""))

	checkinArgs := pluginsdk.SetArgString(pluginsdk.SetArgString(nil, "platform", "kick"), "handle", "bob")
	checkinResp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_RunAction{
			RunAction: &pluginv1.RunActionRequest{
				ActionId: "checkin_user",
				Args:     checkinArgs,
			},
		},
	})
	require.Equal(t, "checked_in", pluginsdk.GetArgString(checkinResp.GetRunActionResponse().GetUpdatedArgs(), "status", ""))

	postMapResp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_RunAction{
			RunAction: &pluginv1.RunActionRequest{
				ActionId: "post_map_link",
				Args:     pluginsdk.SetArgString(nil, "platform", "twitch"),
			},
		},
	})
	require.Equal(t, "http://127.0.0.1:8787/m/cozy/join", pluginsdk.GetArgString(postMapResp.GetRunActionResponse().GetUpdatedArgs(), "join_url", ""))

	endResp := h.send(&pluginv1.HostEnvelope{
		Payload: &pluginv1.HostEnvelope_RunAction{
			RunAction: &pluginv1.RunActionRequest{ActionId: "end_session"},
		},
	})
	require.Equal(t, int64(7), endResp.GetRunActionResponse().GetUpdatedArgs().GetArgs()["checkins"].GetIntVal())
}
