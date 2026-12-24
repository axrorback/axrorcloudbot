// Package validators adds the platform's own rules to Gin's validator and turns
// its errors into the shared error envelope.
package validators

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"reflect"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin/binding"
	"github.com/go-playground/validator/v10"
	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
)

var (
	slugPattern     = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	pricePattern    = regexp.MustCompile(`^\d{1,10}(\.\d{1,2})?$`)
	usernamePattern = regexp.MustCompile(`^[A-Za-z0-9_]{4,64}$`)
	registerOnce    sync.Once
)

func Register() {
	registerOnce.Do(func() {
		v, ok := binding.Validator.Engine().(*validator.Validate)
		if !ok {
			panic("unexpected validator engine")
		}
		v.RegisterTagNameFunc(func(f reflect.StructField) string {
			for _, tag := range []string{"json", "form"} {
				if name, _, _ := strings.Cut(f.Tag.Get(tag), ","); name != "" && name != "-" {
					return name
				}
			}
			return f.Name
		})
		rules := map[string]func(string) bool{
			"slug": slugPattern.MatchString, "price": pricePattern.MatchString, "tgusername": usernamePattern.MatchString,
			"weburl": isWebURL,
			"assignee": func(s string) bool {
				_, err := uuid.Parse(s)
				return err == nil || s == "me" || s == "none"
			},
		}
		for name, valid := range rules {
			if err := v.RegisterValidation(name, func(fl validator.FieldLevel) bool { return valid(fl.Field().String()) }); err != nil {
				panic(err)
			}
		}
	})
}

func isWebURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" && u.User == nil
}

var messages = map[string]string{
	"required": "This field is required.", "email": "Enter a valid email address.", "uuid": "Must be a UUID.",
	"slug": "Use lowercase letters, digits and single dashes.", "price": "Enter an amount like 100 or 99.90.",
	"weburl": "Enter a full http(s) address.", "datetime": "Enter a date as YYYY-MM-DD.", "uppercase": "Use uppercase letters.",
	"tgusername": "Enter a Telegram username without @.", "assignee": "Must be me, none or a UUID.",
}

// Translate converts a binding error. Unknown errors become "invalid request".
func Translate(err error) error {
	var invalid validator.ValidationErrors
	if errors.As(err, &invalid) {
		fields := make(map[string]string, len(invalid))
		for _, f := range invalid {
			_, name, _ := strings.Cut(f.Namespace(), ".")
			fields[strings.TrimPrefix(name, "Page.")] = message(f)
		}
		return apperr.Validation(fields)
	}
	var kind *json.UnmarshalTypeError
	if errors.As(err, &kind) && kind.Field != "" {
		return apperr.Field(kind.Field, "Has the wrong type.")
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return apperr.TooLarge("The request is too large.")
	}
	var date *time.ParseError
	if errors.As(err, &date) {
		return apperr.Invalid("A date has the wrong format.")
	}
	if errors.Is(err, io.EOF) {
		return apperr.Invalid("The request body is empty.")
	}
	return apperr.Invalid("The request could not be read.")
}

func message(f validator.FieldError) string {
	if m, ok := messages[f.Tag()]; ok {
		return m
	}
	number := f.Kind() >= reflect.Int && f.Kind() <= reflect.Float64
	switch f.Tag() {
	case "max":
		if number {
			return "Must be at most " + f.Param() + "."
		}
		return "Must not be longer than " + f.Param() + "."
	case "min":
		return "Must be at least " + f.Param() + "."
	case "len":
		return "Must be exactly " + f.Param() + " characters."
	case "oneof":
		return "Must be one of: " + strings.ReplaceAll(f.Param(), " ", ", ") + "."
	}
	return "Is not valid."
}
