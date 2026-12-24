package config

import (
	"strings"
	"testing"
)

func setValid(t *testing.T) {
	for k, v := range map[string]string{
		"APP_ENV": "production", "POSTGRES_HOST": "db", "POSTGRES_DB": "p", "PLATFORM_DB_USER": "u",
		"PLATFORM_DB_PASSWORD": "p@ss/word", "REDIS_HOST": "redis", "REDIS_PASSWORD": "x", "IDENTITY_URL": "http://identity:8000/",
		"JWT_SECRET_KEY": strings.Repeat("a", 32), "MEDIA_SIGNING_KEY": strings.Repeat("b", 32),
		"INTERNAL_TOKEN_PLATFORM": strings.Repeat("c", 32), "MEDIA_ROOT": "/media", "MEDIA_STORAGE": "local",
	} {
		t.Setenv(k, v)
	}
}

func TestLoadValid(t *testing.T) {
	setValid(t)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != 8090 || cfg.IdentityURL != "http://identity:8000" {
		t.Errorf("unexpected %+v", cfg)
	}
	if !strings.Contains(cfg.Database.DSN(), "p%40ss%2Fword") {
		t.Errorf("password is not escaped: %s", cfg.Database.DSN())
	}
}

func TestLoadReportsEveryProblem(t *testing.T) {
	setValid(t)
	t.Setenv("POSTGRES_HOST", "")
	t.Setenv("JWT_SECRET_KEY", "short")
	t.Setenv("GO_API_PORT", "abc")
	t.Setenv("MEDIA_STORAGE", "s3")
	_, err := Load()
	if err == nil {
		t.Fatal("expected an error")
	}
	for _, want := range []string{"POSTGRES_HOST", "JWT_SECRET_KEY", "GO_API_PORT", "S3_BUCKET"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("missing %s in %v", want, err)
		}
	}
	if strings.Contains(err.Error(), "short") {
		t.Error("the error must not contain the secret")
	}
}
