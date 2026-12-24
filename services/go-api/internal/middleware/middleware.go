// Package middleware contains the cross-cutting parts of the HTTP layer.
package middleware

import (
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net"
	"net/http"
	"regexp"
	"runtime/debug"
	"slices"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/logging"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/ratelimit"
)

// Fail ends the request with the shared error envelope.
func Fail(c *gin.Context, err error) {
	ctx := c.Request.Context()
	var app *apperr.Error
	if !errors.As(err, &app) {
		app = &apperr.Error{Status: http.StatusInternalServerError, Code: "internal_error", Message: "Something went wrong."}
	}
	if app.Status >= http.StatusInternalServerError {
		if ctx.Err() != nil {
			slog.InfoContext(ctx, "client went away", "route", c.FullPath())
		} else {
			slog.ErrorContext(ctx, "request failed", "route", c.FullPath(), "error", err)
		}
	}
	if app.RetryAfter > 0 {
		c.Header("Retry-After", strconv.Itoa(int(math.Ceil(app.RetryAfter.Seconds()))))
	}
	if app.Status == http.StatusUnauthorized {
		c.Header("WWW-Authenticate", "Bearer")
	}
	body := gin.H{"code": app.Code, "message": app.Message, "request_id": logging.RequestID(ctx)}
	if len(app.Fields) > 0 {
		body["fields"] = app.Fields
	}
	c.Header("Cache-Control", "no-store")
	c.AbortWithStatusJSON(app.Status, gin.H{"error": body})
}

var validRequestID = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// Context gives every request an id, logs it, and survives panics.
func Context(c *gin.Context) {
	id := c.GetHeader("X-Request-ID")
	if !validRequestID.MatchString(id) {
		id = uuid.NewString()
	}
	ctx := logging.WithRequestID(c.Request.Context(), id)
	c.Request = c.Request.WithContext(ctx)
	c.Header("X-Request-ID", id)
	start := time.Now()
	defer func() {
		if r := recover(); r != nil {
			slog.DebugContext(ctx, "panic stack", "stack", string(debug.Stack()))
			if c.Writer.Written() {
				slog.ErrorContext(ctx, "panic after the response started", "panic", fmt.Sprint(r), "route", c.FullPath())
				c.Abort()
			} else {
				Fail(c, fmt.Errorf("panic: %v", r))
			}
		}
		if path := c.FullPath(); path != "/healthz" && path != "/readyz" {
			// The query is left out: it can contain signatures and search terms.
			slog.InfoContext(ctx, "request", "method", c.Request.Method, "path", c.Request.URL.Path,
				"status", c.Writer.Status(), "duration_ms", time.Since(start).Milliseconds(), "ip", ClientIP(c))
		}
	}()
	c.Next()
}

// ClientIP is the address nginx determined. nginx always overwrites X-Real-IP,
// and this service is not reachable from outside the internal network.
func ClientIP(c *gin.Context) string {
	if ip := net.ParseIP(c.GetHeader("X-Real-IP")); ip != nil {
		return ip.String()
	}
	host, _, err := net.SplitHostPort(c.Request.RemoteAddr)
	if err != nil {
		return ""
	}
	return host
}

func SecurityHeaders(c *gin.Context) {
	h := c.Writer.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
	h.Set("Cache-Control", "no-store")
}

// CORS allows the configured origins only. The default deployment needs none.
func CORS(origins []string) gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		if origin == "" || !slices.Contains(origins, origin) {
			return
		}
		h := c.Writer.Header()
		h.Set("Access-Control-Allow-Origin", origin)
		h.Add("Vary", "Origin")
		if c.Request.Method == http.MethodOptions {
			h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE")
			h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Request-ID")
			h.Set("Access-Control-Max-Age", "600")
			c.AbortWithStatus(http.StatusNoContent)
		}
	}
}

func BodyLimit(bytes int64) gin.HandlerFunc {
	return func(c *gin.Context) { c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, bytes) }
}

// RateLimit counts per signed-in user, or per address for anonymous visitors.
// If Redis is down the request passes: authentication already fails closed.
func RateLimit(l *ratelimit.Limiter, name string, limit int, window time.Duration) gin.HandlerFunc {
	return func(c *gin.Context) {
		who := "ip:" + ClientIP(c)
		if actor := Actor(c); actor != nil {
			who = "user:" + actor.ID.String()
		}
		ok, wait, err := l.Allow(c.Request.Context(), name+":"+who, limit, window)
		if err != nil {
			slog.WarnContext(c.Request.Context(), "rate limiter is unavailable", "error", err)
			return
		}
		if !ok {
			Fail(c, apperr.RateLimited(wait))
		}
	}
}
