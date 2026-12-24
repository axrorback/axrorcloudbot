// Package signer creates and checks expiring HMAC-signed resource URLs.
package signer

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"strconv"
	"time"
)

type Signer struct {
	key []byte
	ttl time.Duration
	now func() time.Time
}

func New(key string, ttl time.Duration) *Signer {
	return &Signer{key: []byte(key), ttl: ttl, now: time.Now}
}

// WithClock returns a copy that reads the time from now.
func (s *Signer) WithClock(now func() time.Time) *Signer {
	return &Signer{key: s.key, ttl: s.ttl, now: now}
}

// Query returns "exp=…&sig=…" for a resource. The expiry is rounded up to half
// the lifetime so that repeated deliveries produce the same, cacheable URL.
func (s *Signer) Query(resource string) string {
	step := int64(s.ttl.Seconds() / 2)
	exp := (s.now().Unix()/step + 2) * step
	return fmt.Sprintf("exp=%d&sig=%s", exp, s.sign(resource, exp))
}

// Valid reports whether sig authorizes the resource until exp and exp is ahead.
func (s *Signer) Valid(resource, exp, sig string) bool {
	expiry, err := strconv.ParseInt(exp, 10, 64)
	if err != nil || s.now().Unix() > expiry {
		return false
	}
	return hmac.Equal([]byte(sig), []byte(s.sign(resource, expiry)))
}

func (s *Signer) sign(resource string, exp int64) string {
	mac := hmac.New(sha256.New, s.key)
	fmt.Fprintf(mac, "%s\n%d", resource, exp)
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
