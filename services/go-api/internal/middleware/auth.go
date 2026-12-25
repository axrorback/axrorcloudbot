package middleware

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
)

const actorKey = "actor"

// Claims is the access token contract, see ARCHITECTURE.md section 4.
type Claims struct {
	jwt.RegisteredClaims
	SessionID string   `json:"sid"`
	Client    string   `json:"client"`
	Role      string   `json:"role"`
	Perms     []string `json:"perms"`
	Name      string   `json:"name"`
	Username  string   `json:"username"`
	IssuedMS  int64    `json:"iat_ms"`
}

type Authenticator struct {
	secret []byte
	rdb    redis.Cmdable
	parser *jwt.Parser
}

func NewAuthenticator(secret string, rdb redis.Cmdable) *Authenticator {
	return &Authenticator{secret: []byte(secret), rdb: rdb, parser: jwt.NewParser(
		jwt.WithValidMethods([]string{"HS256"}), jwt.WithIssuer("identity"), jwt.WithAudience("platform"),
		jwt.WithExpirationRequired(),
	)}
}

// Optional identifies the caller when a token is present. A bad token is an
// error, not an anonymous visit, so that clients notice and refresh.
func (a *Authenticator) Optional() gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		if header == "" {
			return
		}
		scheme, token, _ := strings.Cut(header, " ")
		if !strings.EqualFold(scheme, "bearer") || token == "" {
			Fail(c, apperr.Unauthenticated("unauthenticated", "Malformed Authorization header."))
			return
		}
		actor, err := a.verify(c.Request.Context(), token)
		if err != nil {
			Fail(c, err)
			return
		}
		actor.IP = ClientIP(c)
		c.Set(actorKey, actor)
	}
}

func (a *Authenticator) verify(ctx context.Context, token string) (*models.Actor, error) {
	var claims Claims
	_, err := a.parser.ParseWithClaims(token, &claims, func(*jwt.Token) (any, error) { return a.secret, nil })
	if errors.Is(err, jwt.ErrTokenExpired) {
		return nil, apperr.Unauthenticated("token_expired", "Access token has expired.")
	}
	invalid := apperr.Unauthenticated("unauthenticated", "Access token is not valid.")
	if err != nil || claims.IssuedMS == 0 || claims.Client == "" {
		return nil, invalid
	}
	user, err := uuid.Parse(claims.Subject)
	if err != nil {
		return nil, invalid
	}
	session, err := uuid.Parse(claims.SessionID)
	if err != nil {
		return nil, invalid
	}
	// Without Redis nobody can tell whether the account was blocked: fail closed.
	marks, err := a.rdb.MGet(ctx, "auth:revoked:user:"+user.String(), "auth:revoked:sid:"+session.String()).Result()
	if err != nil {
		return nil, apperr.Unavailable(err)
	}
	revoked := marks[1] != nil
	if text, ok := marks[0].(string); ok {
		since, err := strconv.ParseInt(text, 10, 64)
		revoked = revoked || err != nil || claims.IssuedMS < since
	}
	if revoked {
		return nil, apperr.Unauthenticated("token_revoked", "Access token was revoked.")
	}
	return &models.Actor{
		ID: user, SessionID: session, Client: claims.Client, Role: claims.Role, Name: claims.Name,
		Username: claims.Username, Perms: claims.Perms,
	}, nil
}

// Actor returns the caller, or nil for anonymous visitors.
func Actor(c *gin.Context) *models.Actor {
	actor, _ := c.Get(actorKey)
	a, _ := actor.(*models.Actor)
	return a
}

func RequireUser(c *gin.Context) {
	if Actor(c) == nil {
		Fail(c, apperr.Unauthenticated("unauthenticated", "Sign in first."))
	}
}

// Require passes callers that hold any of the permissions.
func Require(permissions ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		actor := Actor(c)
		if actor == nil {
			Fail(c, apperr.Unauthenticated("unauthenticated", "Sign in first."))
			return
		}
		for _, p := range permissions {
			if actor.Can(p) {
				return
			}
		}
		Fail(c, apperr.Forbidden("You do not have permission to do this."))
	}
}
