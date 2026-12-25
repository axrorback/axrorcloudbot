package signer

import (
	"net/url"
	"testing"
	"time"
)

func TestSigner(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	s := New("0123456789abcdef0123456789abcdef", time.Hour).WithClock(func() time.Time { return now })
	q, err := url.ParseQuery(s.Query("media:1"))
	if err != nil {
		t.Fatal(err)
	}
	exp, sig := q.Get("exp"), q.Get("sig")
	if !s.Valid("media:1", exp, sig) {
		t.Fatal("fresh signature must be valid")
	}
	if s.Valid("media:2", exp, sig) || s.Valid("media:1", exp+"0", sig) || s.Valid("media:1", "x", sig) || s.Valid("media:1", exp, "") {
		t.Fatal("changed input must be invalid")
	}
	if New("another-key", time.Hour).WithClock(func() time.Time { return now }).Valid("media:1", exp, sig) {
		t.Fatal("other key must not validate")
	}
	now = now.Add(2 * time.Hour)
	if s.Valid("media:1", exp, sig) {
		t.Fatal("expired signature must be invalid")
	}
}
