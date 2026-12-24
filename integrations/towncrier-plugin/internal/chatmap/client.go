// Package chatmap provides an HTTP client for ChatMap's /api/bot/* endpoints
// routed through TownCrier's sandboxed HTTP host call interface.
package chatmap

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

const defaultHTTPTimeoutMs = 5000

// HTTPDoer executes outbound HTTP requests (implemented by *pluginsdk.Host).
type HTTPDoer interface {
	HTTPDo(req *pluginv1.HTTPRequest) (*pluginv1.HTTPResponse, error)
}

// SessionInfo describes an active or ended ChatMap broadcast session.
type SessionInfo struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	StartedAt string `json:"startedAt"`
	EndedAt   string `json:"endedAt,omitempty"`
	Checkins  int    `json:"checkins"`
	Countries int    `json:"countries"`
	States    int    `json:"states"`
}

// SessionResponse is returned by /api/bot/session/start and /api/bot/session/end.
type SessionResponse struct {
	OK          bool         `json:"ok"`
	AlreadyLive bool         `json:"alreadyLive,omitempty"`
	Session     *SessionInfo `json:"session,omitempty"`
	Error       string       `json:"error,omitempty"`
}

// AllTimeStats captures cumulative community map totals.
type AllTimeStats struct {
	Viewers   int `json:"viewers"`
	Countries int `json:"countries"`
	States    int `json:"states"`
}

// TodayStats captures live broadcast check-in totals.
type TodayStats struct {
	Checkins  int `json:"checkins"`
	Countries int `json:"countries"`
	States    int `json:"states"`
}

// StatsResponse is returned by GET /api/bot/stats.
type StatsResponse struct {
	Slug        string       `json:"slug"`
	MapTitle    string       `json:"mapTitle"`
	MapURL      string       `json:"mapUrl"`
	JoinURL     string       `json:"joinUrl"`
	LiveSession *SessionInfo `json:"liveSession"`
	AllTime     AllTimeStats `json:"allTime"`
	Today       *TodayStats  `json:"today"`
	Error       string       `json:"error,omitempty"`
}

// UnlockedRegion describes a newly unlocked country or state reported by check-in.
type UnlockedRegion struct {
	NewCountry   string `json:"newCountry,omitempty"`
	NewState     string `json:"newState,omitempty"`
	DelaySeconds int    `json:"delaySeconds,omitempty"`
}

// CheckInResponse is returned by POST /api/bot/checkin.
type CheckInResponse struct {
	OK       bool            `json:"ok"`
	Status   string          `json:"status"`
	Reply    string          `json:"reply,omitempty"`
	JoinURL  string          `json:"joinUrl,omitempty"`
	Unlocked *UnlockedRegion `json:"unlocked,omitempty"`
	Error    string          `json:"error,omitempty"`
}

// MilestoneItem represents a privacy-delayed milestone ready for announcement.
type MilestoneItem struct {
	ID           string `json:"id"`
	Kind         string `json:"kind"`
	Label        string `json:"label"`
	Detail       string `json:"detail"`
	VisibleAfter string `json:"visibleAfter"`
	CreatedAt    string `json:"createdAt"`
	ChatMessage  string `json:"chatMessage"`
}

// MilestonesResponse is returned by GET /api/bot/milestones.
type MilestonesResponse struct {
	Milestones []MilestoneItem `json:"milestones"`
	ServerTime string          `json:"serverTime"`
	Error      string          `json:"error,omitempty"`
}

// APIError represents an HTTP error response returned by ChatMap.
type APIError struct {
	Status  int
	Message string
}

// Error implements the error interface.
func (e *APIError) Error() string {
	if e == nil {
		return ""
	}
	if e.Message != "" {
		return fmt.Sprintf("chatmap HTTP %d: %s", e.Status, e.Message)
	}
	return fmt.Sprintf("chatmap HTTP %d", e.Status)
}

// Client calls ChatMap's authenticated /api/bot/* routes.
type Client struct {
	doer    HTTPDoer
	baseURL string
	apiKey  string
}

// NewClient constructs a validated ChatMap Bot API client.
func NewClient(doer HTTPDoer, baseURL, apiKey string) (*Client, error) {
	if doer == nil {
		return nil, errors.New("http doer is required")
	}
	trimmedURL := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if trimmedURL == "" {
		return nil, errors.New("server URL is required")
	}
	parsed, err := url.Parse(trimmedURL)
	if err != nil {
		return nil, fmt.Errorf("invalid server URL: %w", err)
	}
	scheme := strings.ToLower(parsed.Scheme)
	if (scheme != "http" && scheme != "https") || parsed.Host == "" {
		return nil, errors.New("server URL must be an http:// or https:// URL with a host")
	}
	trimmedKey := strings.TrimSpace(apiKey)
	if trimmedKey == "" {
		return nil, errors.New("bot API key is required")
	}
	return &Client{
		doer:    doer,
		baseURL: trimmedURL,
		apiKey:  trimmedKey,
	}, nil
}

// StartSession opens or reuses a live ChatMap broadcast session.
func (c *Client) StartSession(title string, forceNew bool) (*SessionResponse, error) {
	payload := struct {
		Title    string `json:"title,omitempty"`
		ForceNew bool   `json:"forceNew,omitempty"`
	}{
		Title:    strings.TrimSpace(title),
		ForceNew: forceNew,
	}
	var out SessionResponse
	if err := c.doJSON(http.MethodPost, "/api/bot/session/start", payload, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// EndSession closes the currently active ChatMap broadcast session.
func (c *Client) EndSession() (*SessionResponse, error) {
	var out SessionResponse
	if err := c.doJSON(http.MethodPost, "/api/bot/session/end", struct{}{}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// GetStats fetches map URLs and cumulative / live session statistics.
func (c *Client) GetStats() (*StatsResponse, error) {
	var out StatsResponse
	if err := c.doJSON(http.MethodGet, "/api/bot/stats", nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// CheckIn records a viewer check-in via explicit command or passive auto-chat.
func (c *Client) CheckIn(platform, handle, source string) (*CheckInResponse, error) {
	payload := struct {
		Platform string `json:"platform"`
		Handle   string `json:"handle"`
		Source   string `json:"source"`
	}{
		Platform: strings.ToLower(strings.TrimSpace(platform)),
		Handle:   strings.TrimPrefix(strings.TrimSpace(handle), "@"),
		Source:   strings.TrimSpace(source),
	}
	var out CheckInResponse
	if err := c.doJSON(http.MethodPost, "/api/bot/checkin", payload, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// GetMilestones polls newly visible milestone events since the given ISO timestamp.
func (c *Client) GetMilestones(since string) (*MilestonesResponse, error) {
	path := "/api/bot/milestones"
	if s := strings.TrimSpace(since); s != "" {
		path += "?since=" + url.QueryEscape(s)
	}
	var out MilestonesResponse
	if err := c.doJSON(http.MethodGet, path, nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) doJSON(method, path string, reqBody, out any) error {
	headers := map[string]string{
		"Authorization": "Bearer " + c.apiKey,
		"Accept":        "application/json",
	}
	var rawBody []byte
	if reqBody != nil {
		encoded, err := json.Marshal(reqBody)
		if err != nil {
			return fmt.Errorf("encode request body: %w", err)
		}
		rawBody = encoded
		headers["Content-Type"] = "application/json"
	}

	resp, err := c.doer.HTTPDo(&pluginv1.HTTPRequest{
		Method:    method,
		Url:       c.baseURL + path,
		Headers:   headers,
		Body:      rawBody,
		TimeoutMs: defaultHTTPTimeoutMs,
	})
	if err != nil {
		return err
	}
	if resp == nil {
		return errors.New("empty HTTP response")
	}
	if respErr := strings.TrimSpace(resp.GetError()); respErr != "" {
		return errors.New(respErr)
	}
	status := int(resp.GetStatus())
	body := resp.GetBody()
	if status < 200 || status >= 300 {
		msg := extractErrorMessage(body)
		return &APIError{Status: status, Message: msg}
	}
	if out == nil || len(body) == 0 {
		return nil
	}
	if err := json.Unmarshal(body, out); err != nil {
		return fmt.Errorf("decode chatmap response: %w", err)
	}
	return nil
}

func extractErrorMessage(body []byte) string {
	if len(body) == 0 {
		return ""
	}
	var errPayload struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(body, &errPayload); err == nil && strings.TrimSpace(errPayload.Error) != "" {
		return strings.TrimSpace(errPayload.Error)
	}
	raw := strings.TrimSpace(string(body))
	if len(raw) > 200 {
		raw = raw[:200] + "..."
	}
	return raw
}
