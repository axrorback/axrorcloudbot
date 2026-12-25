// Package apperr defines the errors that services return and handlers translate
// to HTTP. Anything that is not an *Error becomes a logged 500.
package apperr

import (
	"errors"
	"net/http"
	"time"
)

type Error struct {
	Status     int
	Code       string
	Message    string
	Fields     map[string]string
	RetryAfter time.Duration
	cause      error
}

func (e *Error) Error() string {
	if e.cause != nil {
		return e.Message + ": " + e.cause.Error()
	}
	return e.Message
}

func (e *Error) Unwrap() error { return e.cause }

// Is makes errors.Is compare by code, so that tests and callers can match on the
// kind of failure regardless of the message.
func (e *Error) Is(target error) bool {
	var other *Error
	return errors.As(target, &other) && other.Code == e.Code
}

func NotFound(what string) *Error {
	return &Error{Status: http.StatusNotFound, Code: "not_found", Message: what + " not found."}
}

func Unauthenticated(code, message string) *Error {
	return &Error{Status: http.StatusUnauthorized, Code: code, Message: message}
}

func Forbidden(message string) *Error {
	return &Error{Status: http.StatusForbidden, Code: "forbidden", Message: message}
}

func Conflict(message string) *Error {
	return &Error{Status: http.StatusConflict, Code: "conflict", Message: message}
}

func Invalid(message string) *Error {
	return &Error{Status: http.StatusBadRequest, Code: "invalid_request", Message: message}
}

// Field reports one invalid input field.
func Field(name, message string) *Error {
	return Validation(map[string]string{name: message})
}

func Validation(fields map[string]string) *Error {
	return &Error{
		Status: http.StatusUnprocessableEntity, Code: "validation_error",
		Message: "Some fields are invalid.", Fields: fields,
	}
}

func TooLarge(message string) *Error {
	return &Error{Status: http.StatusRequestEntityTooLarge, Code: "file_too_large", Message: message}
}

func UnsupportedMedia(message string) *Error {
	return &Error{Status: http.StatusUnsupportedMediaType, Code: "unsupported_media_type", Message: message}
}

func RateLimited(retryAfter time.Duration) *Error {
	return &Error{
		Status: http.StatusTooManyRequests, Code: "rate_limited",
		Message: "Too many requests. Try again later.", RetryAfter: retryAfter,
	}
}

func Unavailable(cause error) *Error {
	return &Error{
		Status: http.StatusServiceUnavailable, Code: "dependency_unavailable",
		Message: "A required service is temporarily unavailable.", cause: cause,
	}
}
