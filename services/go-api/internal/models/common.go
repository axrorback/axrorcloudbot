// Package models holds the data that travels between layers.
package models

import (
	"slices"
	"time"

	"github.com/google/uuid"
)

// Actor is the authenticated caller, taken from a verified access token.
type Actor struct {
	ID        uuid.UUID
	SessionID uuid.UUID
	Client    string
	Role      string
	Name      string
	Username  string
	Perms     []string
	IP        string
}

func (a *Actor) Can(permission string) bool {
	return a != nil && slices.Contains(a.Perms, permission)
}

// Permission codes granted by Django. See API.md.
const (
	PermDashboard      = "dashboard.view"
	PermUsersView      = "users.view"
	PermArticlesWrite  = "articles.write"
	PermArticlesPub    = "articles.publish"
	PermArticlesDelete = "articles.delete"
	PermTaxonomy       = "taxonomy.manage"
	PermContent        = "content.manage"
	PermTicketsView    = "tickets.view"
	PermTicketsReply   = "tickets.reply"
	PermTicketsAssign  = "tickets.assign"
	PermLogs           = "logs.view"
	PermSystem         = "system.view"
	PermSettings       = "settings.manage"
)

// User is a person as Django describes them.
type User struct {
	ID               uuid.UUID `json:"id"`
	TelegramID       *int64    `json:"telegram_id"`
	DisplayName      string    `json:"display_name"`
	TelegramUsername string    `json:"telegram_username"`
	PhotoURL         string    `json:"photo_url"`
	Language         string    `json:"language"`
	Role             string    `json:"role"`
	Status           string    `json:"status"`
	Permissions      []string  `json:"permissions"`
}

// UserRef is the part of a user that is safe to show next to content.
type UserRef struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type DayCount struct {
	Day   string `json:"day"`
	Count int64  `json:"count"`
}

type UserStats struct {
	Total         int64      `json:"total"`
	Active        int64      `json:"active"`
	ActiveToday   int64      `json:"active_today"`
	New           int64      `json:"new"`
	Blocked       int64      `json:"blocked"`
	Registrations []DayCount `json:"registrations"`
}

type Page struct {
	Number int `form:"page" binding:"omitempty,min=1,max=10000"`
	Size   int `form:"page_size" binding:"omitempty,min=1,max=100"`
}

func (p Page) Limit() int {
	if p.Size == 0 {
		return 20
	}
	return p.Size
}

func (p Page) Index() int { return max(p.Number, 1) }

func (p Page) Offset() int { return (p.Index() - 1) * p.Limit() }

type List[T any] struct {
	Items    []T   `json:"items"`
	Page     int   `json:"page"`
	PageSize int   `json:"page_size"`
	Total    int64 `json:"total"`
}

func NewList[T any](items []T, page Page, total int64) List[T] {
	if items == nil {
		items = []T{}
	}
	return List[T]{Items: items, Page: page.Index(), PageSize: page.Limit(), Total: total}
}

type Activity struct {
	ID           uuid.UUID      `json:"id"`
	ActorID      *uuid.UUID     `json:"actor_id"`
	ActorName    string         `json:"actor_name"`
	Action       string         `json:"action"`
	ResourceType string         `json:"resource_type"`
	ResourceID   string         `json:"resource_id"`
	IP           *string        `json:"ip"`
	Metadata     map[string]any `json:"metadata"`
	CreatedAt    time.Time      `json:"created_at"`
}

type ActivityFilter struct {
	Page
	ActorID string `form:"actor_id" binding:"omitempty,uuid"`
	Action  string `form:"action" binding:"omitempty,max=50"` // prefix, for example "article."
	From    string `form:"from" binding:"omitempty,datetime=2006-01-02"`
	To      string `form:"to" binding:"omitempty,datetime=2006-01-02"`
}

type SystemEvent struct {
	ID        uuid.UUID      `json:"id"`
	Level     string         `json:"level"`
	Source    string         `json:"source"`
	Message   string         `json:"message"`
	Metadata  map[string]any `json:"metadata"`
	CreatedAt time.Time      `json:"created_at"`
}

type SystemEventFilter struct {
	Page
	Level string `form:"level" binding:"omitempty,oneof=info warning error"`
}
