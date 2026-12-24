package models

import (
	"io"
	"time"

	"github.com/google/uuid"
)

const (
	TicketNew        = "new"
	TicketInReview   = "in_review"
	TicketInProgress = "in_progress"
	TicketWaiting    = "waiting_for_user"
	TicketAnswered   = "answered"
	TicketClosed     = "closed"
	TicketRejected   = "rejected"

	AuthorUser  = "user"
	AuthorStaff = "staff"
	AuthorEvent = "event"
)

type Ticket struct {
	ID            uuid.UUID  `json:"id"`
	Number        string     `json:"number"`
	UserID        uuid.UUID  `json:"-"`
	Subject       string     `json:"subject"`
	Category      string     `json:"category"`
	Status        string     `json:"status"`
	Priority      string     `json:"priority"`
	AssignedTo    *uuid.UUID `json:"-"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
	LastMessageAt time.Time  `json:"last_message_at"`
	ClosedAt      *time.Time `json:"closed_at"`
}

func (t Ticket) Finished() bool { return t.Status == TicketClosed || t.Status == TicketRejected }

// AdminTicket adds the people behind a ticket. Users never receive it.
type AdminTicket struct {
	Ticket
	User     UserRef  `json:"user"`
	Assignee *UserRef `json:"assignee"`
}

type Attachment struct {
	ID           uuid.UUID `json:"id"`
	MessageID    uuid.UUID `json:"-"`
	StorageKey   string    `json:"-"`
	OriginalName string    `json:"original_name"`
	MIMEType     string    `json:"mime_type"`
	SizeBytes    int64     `json:"size_bytes"`
}

type TicketMessage struct {
	ID          uuid.UUID    `json:"id"`
	AuthorID    uuid.UUID    `json:"-"`
	AuthorKind  string       `json:"author_kind"`
	AuthorName  string       `json:"author_name"`
	Body        string       `json:"body"`
	Internal    bool         `json:"internal"`
	Attachments []Attachment `json:"attachments"`
	CreatedAt   time.Time    `json:"created_at"`
}

type TicketDetail struct {
	Ticket
	Messages []TicketMessage `json:"messages"`
}

type AdminTicketDetail struct {
	AdminTicket
	Messages []TicketMessage `json:"messages"`
}

type TicketInput struct {
	Subject     string `form:"subject" binding:"required,max=200"`
	Category    string `form:"category" binding:"required,oneof=programming django_python go devops infrastructure collaboration app_issue general other"`
	Priority    string `form:"priority" binding:"omitempty,oneof=low normal high"`
	Description string `form:"description" binding:"required,max=10000"`
}

type MessageInput struct {
	Body string `form:"body" binding:"required,max=10000"`
}

type StaffMessageInput struct {
	Body     string `form:"body" binding:"required,max=10000"`
	Internal bool   `form:"internal"`
	// Status after the reply. Empty means "answered"; ignored for internal notes.
	Status string `form:"status" binding:"omitempty,oneof=in_review in_progress waiting_for_user answered closed"`
}

type TicketUpdate struct {
	Status   *string `json:"status" binding:"omitempty,oneof=new in_review in_progress waiting_for_user answered closed rejected"`
	Priority *string `json:"priority" binding:"omitempty,oneof=low normal high urgent"`
	// AssignedTo: a staff UUID, or an empty string to unassign.
	AssignedTo *string `json:"assigned_to"`
}

type TicketQuery struct {
	Page
	Status string `form:"status" binding:"omitempty,oneof=new in_review in_progress waiting_for_user answered closed rejected"`
}

type AdminTicketQuery struct {
	Page
	Search   string `form:"q" binding:"omitempty,max=100"`
	Status   string `form:"status" binding:"omitempty,oneof=new in_review in_progress waiting_for_user answered closed rejected open"`
	Category string `form:"category" binding:"omitempty,max=30"`
	Priority string `form:"priority" binding:"omitempty,oneof=low normal high urgent"`
	Assignee string `form:"assignee" binding:"omitempty,assignee"` // me, none or a UUID
	UserID   string `form:"user_id" binding:"omitempty,uuid"`
}

// Upload is an unread file from a request.
type Upload struct {
	Name string
	Size int64
	Open func() (io.ReadCloser, error)
}
