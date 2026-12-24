package chatmap

import (
	"encoding/json"
	"errors"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

type stubHTTPDoer struct {
	lastReq *pluginv1.HTTPRequest
	resp    *pluginv1.HTTPResponse
	err     error
}

func (s *stubHTTPDoer) HTTPDo(req *pluginv1.HTTPRequest) (*pluginv1.HTTPResponse, error) {
	s.lastReq = req
	return s.resp, s.err
}

func TestNewClientValidation(t *testing.T) {
	doer := &stubHTTPDoer{}

	tests := []struct {
		name    string
		doer    HTTPDoer
		baseURL string
		apiKey  string
		wantErr string
	}{
		{name: "nil doer", doer: nil, baseURL: "http://127.0.0.1:8787", apiKey: "k", wantErr: "http doer is required"},
		{name: "empty url", doer: doer, baseURL: "  ", apiKey: "k", wantErr: "server URL is required"},
		{name: "bad scheme", doer: doer, baseURL: "ftp://example.com", apiKey: "k", wantErr: "http:// or https://"},
		{name: "missing host", doer: doer, baseURL: "https://", apiKey: "k", wantErr: "with a host"},
		{name: "empty key", doer: doer, baseURL: "https://chatmap.example.com/", apiKey: " ", wantErr: "bot API key is required"},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, err := NewClient(tc.doer, tc.baseURL, tc.apiKey)
			require.ErrorContains(t, err, tc.wantErr)
		})
	}

	c, err := NewClient(doer, " https://chatmap.example.com/// ", " secret-key ")
	require.NoError(t, err)
	require.Equal(t, "https://chatmap.example.com", c.baseURL)
	require.Equal(t, "secret-key", c.apiKey)
}

func TestClientEndpoints(t *testing.T) {
	doer := &stubHTTPDoer{}
	client, err := NewClient(doer, "http://127.0.0.1:8787/", "test-bot-key")
	require.NoError(t, err)

	t.Run("StartSession", func(t *testing.T) {
		doer.resp = &pluginv1.HTTPResponse{
			Status: http.StatusCreated,
			Body:   []byte(`{"ok":true,"alreadyLive":false,"session":{"id":"s1","title":"Cozy Night","startedAt":"2026-12-18T18:00:00Z","checkins":0,"countries":0,"states":0}}`),
		}
		res, callErr := client.StartSession(" Cozy Night ", true)
		require.NoError(t, callErr)
		require.True(t, res.OK)
		require.Equal(t, "http://127.0.0.1:8787/api/bot/session/start", doer.lastReq.GetUrl())
		require.Equal(t, http.MethodPost, doer.lastReq.GetMethod())
		require.Equal(t, "Bearer test-bot-key", doer.lastReq.GetHeaders()["Authorization"])
		require.Equal(t, "application/json", doer.lastReq.GetHeaders()["Content-Type"])
		var body map[string]any
		require.NoError(t, json.Unmarshal(doer.lastReq.GetBody(), &body))
		require.Equal(t, "Cozy Night", body["title"])
		require.Equal(t, true, body["forceNew"])
		require.Equal(t, "s1", res.Session.ID)
	})

	t.Run("EndSession", func(t *testing.T) {
		doer.resp = &pluginv1.HTTPResponse{
			Status: http.StatusOK,
			Body:   []byte(`{"ok":true,"session":{"id":"s1","title":"Cozy Night","startedAt":"2026-12-18T18:00:00Z","endedAt":"2026-12-18T20:00:00Z","checkins":12,"countries":4,"states":6}}`),
		}
		res, callErr := client.EndSession()
		require.NoError(t, callErr)
		require.True(t, res.OK)
		require.Equal(t, "http://127.0.0.1:8787/api/bot/session/end", doer.lastReq.GetUrl())
		require.Equal(t, 12, res.Session.Checkins)
	})

	t.Run("GetStats", func(t *testing.T) {
		doer.resp = &pluginv1.HTTPResponse{
			Status: http.StatusOK,
			Body:   []byte(`{"slug":"cozy_stream","mapTitle":"Cozy Map","mapUrl":"http://127.0.0.1:8787/m/cozy_stream","joinUrl":"http://127.0.0.1:8787/m/cozy_stream/join","liveSession":null,"allTime":{"viewers":40,"countries":9,"states":14},"today":null}`),
		}
		res, callErr := client.GetStats()
		require.NoError(t, callErr)
		require.Equal(t, http.MethodGet, doer.lastReq.GetMethod())
		require.Equal(t, "http://127.0.0.1:8787/api/bot/stats", doer.lastReq.GetUrl())
		require.Equal(t, 40, res.AllTime.Viewers)
		require.Equal(t, "http://127.0.0.1:8787/m/cozy_stream/join", res.JoinURL)
	})

	t.Run("CheckIn", func(t *testing.T) {
		doer.resp = &pluginv1.HTTPResponse{
			Status: http.StatusOK,
			Body:   []byte(`{"ok":true,"status":"checked_in","reply":"Welcome back, viewer1! You're checked in to Cozy Map!","unlocked":{"newCountry":"Canada","newState":null,"delaySeconds":30}}`),
		}
		res, callErr := client.CheckIn("TIKTOK", "@Viewer1", "auto_chat")
		require.NoError(t, callErr)
		require.Equal(t, "http://127.0.0.1:8787/api/bot/checkin", doer.lastReq.GetUrl())
		var body map[string]string
		require.NoError(t, json.Unmarshal(doer.lastReq.GetBody(), &body))
		require.Equal(t, "tiktok", body["platform"])
		require.Equal(t, "Viewer1", body["handle"])
		require.Equal(t, "auto_chat", body["source"])
		require.Equal(t, "checked_in", res.Status)
		require.NotNil(t, res.Unlocked)
		require.Equal(t, "Canada", res.Unlocked.NewCountry)
		require.Empty(t, res.Unlocked.NewState)
	})

	t.Run("GetMilestones", func(t *testing.T) {
		doer.resp = &pluginv1.HTTPResponse{
			Status: http.StatusOK,
			Body:   []byte(`{"milestones":[{"id":"m1","kind":"new_country","label":"Today's stream reached Japan!","detail":"5 countries checked in today","visibleAfter":"2026-12-18T18:01:00Z","createdAt":"2026-12-18T18:00:30Z","chatMessage":"Today's stream reached Japan! (5 countries checked in today)"}],"serverTime":"2026-12-18T18:01:10Z"}`),
		}
		res, callErr := client.GetMilestones("2026-12-18T18:00:00Z")
		require.NoError(t, callErr)
		require.Equal(t, "http://127.0.0.1:8787/api/bot/milestones?since=2026-12-18T18%3A00%3A00Z", doer.lastReq.GetUrl())
		require.Len(t, res.Milestones, 1)
		require.Equal(t, "m1", res.Milestones[0].ID)
	})
}

func TestClientErrorHandling(t *testing.T) {
	doer := &stubHTTPDoer{}
	client, err := NewClient(doer, "http://127.0.0.1:8787", "bad-key")
	require.NoError(t, err)

	doer.err = errors.New("sandbox blocked")
	_, callErr := client.GetStats()
	require.ErrorContains(t, callErr, "sandbox blocked")

	doer.err = nil
	doer.resp = &pluginv1.HTTPResponse{Status: 0, Error: "connection refused"}
	_, callErr = client.GetStats()
	require.ErrorContains(t, callErr, "connection refused")

	doer.resp = &pluginv1.HTTPResponse{
		Status: http.StatusUnauthorized,
		Body:   []byte(`{"error":"Invalid or missing bot API key"}`),
	}
	_, callErr = client.GetStats()
	var apiErr *APIError
	require.ErrorAs(t, callErr, &apiErr)
	require.Equal(t, http.StatusUnauthorized, apiErr.Status)
	require.Equal(t, "Invalid or missing bot API key", apiErr.Message)

	doer.resp = &pluginv1.HTTPResponse{
		Status: http.StatusOK,
		Body:   []byte(`{not-json`),
	}
	_, callErr = client.GetStats()
	require.ErrorContains(t, callErr, "decode chatmap response")
}
