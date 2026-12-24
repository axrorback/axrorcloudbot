package services

import (
	"bytes"
	"context"
	"errors"
	"io"
	"log/slog"
	"path/filepath"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/storage"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/sniff"
)

const (
	maxFilesPerMessage = 5
	maxOpenTickets     = 20
)

type Tickets struct {
	store    *repositories.Store
	users    Users
	files    storage.Storage
	maxBytes int64
	now      func() time.Time
}

func NewTickets(store *repositories.Store, users Users, files storage.Storage, maxBytes int64) *Tickets {
	return &Tickets{store: store, users: users, files: files, maxBytes: maxBytes, now: time.Now}
}

// --- Users ------------------------------------------------------------------

func (s *Tickets) Create(ctx context.Context, actor *models.Actor, in models.TicketInput, uploads []models.Upload) (models.TicketDetail, error) {
	in.Subject, in.Description = strings.TrimSpace(in.Subject), strings.TrimSpace(in.Description)
	if in.Subject == "" || in.Description == "" {
		return models.TicketDetail{}, apperr.Field("description", "Describe your request.")
	}
	if in.Priority == "" {
		in.Priority = "normal"
	}
	open, err := s.store.Tickets.CountUnfinished(ctx, actor.ID)
	if err != nil {
		return models.TicketDetail{}, err
	}
	if open >= maxOpenTickets {
		return models.TicketDetail{}, apperr.Conflict("You have too many open requests. Close one of them first.")
	}
	attachments, err := s.storeFiles(ctx, uploads)
	if err != nil {
		return models.TicketDetail{}, err
	}
	var ticket models.Ticket
	err = s.store.InTx(ctx, func(tx *repositories.Store) (err error) {
		if ticket, err = tx.Tickets.Create(ctx, actor.ID, in); err != nil {
			return err
		}
		if _, err = tx.Tickets.AddMessage(ctx, ticket.ID, models.TicketMessage{
			AuthorID: actor.ID, AuthorKind: models.AuthorUser, Body: in.Description, Attachments: attachments,
		}); err != nil {
			return err
		}
		return tx.Outbox.Add(ctx, notification("ticket.created", models.Recipient{Kind: "admin"}, ticket,
			map[string]string{"category": ticket.Category, "from": actor.Name, "excerpt": excerpt(in.Description)}))
	})
	if err != nil {
		s.discardFiles(ctx, attachments)
		return models.TicketDetail{}, err
	}
	return s.forUser(ctx, ticket)
}

func (s *Tickets) List(ctx context.Context, actor *models.Actor, q models.TicketQuery) (models.List[models.Ticket], error) {
	items, total, err := s.store.Tickets.ListForUser(ctx, actor.ID, q)
	return models.NewList(items, q.Page, total), err
}

func (s *Tickets) Get(ctx context.Context, actor *models.Actor, id uuid.UUID) (models.TicketDetail, error) {
	ticket, err := s.owned(ctx, s.store.Tickets.ByID, actor, id)
	if err != nil {
		return models.TicketDetail{}, err
	}
	return s.forUser(ctx, ticket)
}

func (s *Tickets) UserReply(ctx context.Context, actor *models.Actor, id uuid.UUID, in models.MessageInput, uploads []models.Upload) (models.TicketDetail, error) {
	body := strings.TrimSpace(in.Body)
	if body == "" {
		return models.TicketDetail{}, apperr.Field("body", "Write a message.")
	}
	if _, err := s.owned(ctx, s.store.Tickets.ByID, actor, id); err != nil {
		return models.TicketDetail{}, err // before files are stored
	}
	attachments, err := s.storeFiles(ctx, uploads)
	if err != nil {
		return models.TicketDetail{}, err
	}
	var ticket models.Ticket
	err = s.store.InTx(ctx, func(tx *repositories.Store) (err error) {
		if ticket, err = s.owned(ctx, tx.Tickets.Lock, actor, id); err != nil {
			return err
		}
		if ticket.Finished() {
			return apperr.Conflict("This request is closed. Please submit a new one.")
		}
		m, err := tx.Tickets.AddMessage(ctx, id, models.TicketMessage{
			AuthorID: actor.ID, AuthorKind: models.AuthorUser, Body: body, Attachments: attachments,
		})
		if err != nil {
			return err
		}
		if ticket.Status == models.TicketAnswered || ticket.Status == models.TicketWaiting {
			ticket.Status = models.TicketInProgress // the ball is back in our court
		}
		ticket.LastMessageAt = m.CreatedAt
		if ticket, err = tx.Tickets.Save(ctx, ticket); err != nil {
			return err
		}
		to := models.Recipient{Kind: "admin"}
		if ticket.AssignedTo != nil {
			to = models.Recipient{Kind: "user", UserID: ticket.AssignedTo}
		}
		return tx.Outbox.Add(ctx, notification("ticket.user_message", to, ticket,
			map[string]string{"from": actor.Name, "excerpt": excerpt(body)}))
	})
	if err != nil {
		s.discardFiles(ctx, attachments)
		return models.TicketDetail{}, err
	}
	return s.forUser(ctx, ticket)
}

func (s *Tickets) UserClose(ctx context.Context, actor *models.Actor, id uuid.UUID) (models.TicketDetail, error) {
	var ticket models.Ticket
	err := s.store.InTx(ctx, func(tx *repositories.Store) (err error) {
		if ticket, err = s.owned(ctx, tx.Tickets.Lock, actor, id); err != nil {
			return err
		}
		if ticket.Finished() {
			return apperr.Conflict("This request is already closed.")
		}
		ticket.Status = models.TicketClosed
		if ticket, err = tx.Tickets.Save(ctx, ticket); err != nil {
			return err
		}
		return addEvent(ctx, tx, ticket.ID, actor.ID, "status:"+ticket.Status)
	})
	if err != nil {
		return models.TicketDetail{}, err
	}
	return s.forUser(ctx, ticket)
}

// owned answers "not found" for tickets of other people, so ids reveal nothing.
func (s *Tickets) owned(ctx context.Context, load func(context.Context, uuid.UUID) (models.Ticket, error), actor *models.Actor, id uuid.UUID) (models.Ticket, error) {
	ticket, err := load(ctx, id)
	if err == nil && ticket.UserID != actor.ID {
		return models.Ticket{}, apperr.NotFound("Ticket")
	}
	return ticket, err
}

func (s *Tickets) forUser(ctx context.Context, ticket models.Ticket) (models.TicketDetail, error) {
	messages, err := s.messages(ctx, ticket.ID, false)
	return models.TicketDetail{Ticket: ticket, Messages: messages}, err
}

// --- Staff ------------------------------------------------------------------

func (s *Tickets) AdminList(ctx context.Context, actor *models.Actor, q models.AdminTicketQuery) (models.List[models.AdminTicket], error) {
	var matching []uuid.UUID
	if q.Search != "" {
		var err error
		if matching, err = s.users.Search(ctx, q.Search); err != nil {
			slog.WarnContext(ctx, "searching tickets without user names", "error", err)
		}
	}
	items, total, err := s.store.Tickets.ListAdmin(ctx, q, actor.ID, matching)
	if err != nil {
		return models.List[models.AdminTicket]{}, err
	}
	return models.NewList(s.withPeople(ctx, items), q.Page, total), nil
}

func (s *Tickets) AdminGet(ctx context.Context, id uuid.UUID) (models.AdminTicketDetail, error) {
	ticket, err := s.store.Tickets.ByID(ctx, id)
	if err != nil {
		return models.AdminTicketDetail{}, err
	}
	messages, err := s.messages(ctx, id, true)
	return models.AdminTicketDetail{AdminTicket: s.withPeople(ctx, []models.Ticket{ticket})[0], Messages: messages}, err
}

func (s *Tickets) StaffReply(ctx context.Context, actor *models.Actor, id uuid.UUID, in models.StaffMessageInput, uploads []models.Upload) (models.AdminTicketDetail, error) {
	body := strings.TrimSpace(in.Body)
	if body == "" {
		return models.AdminTicketDetail{}, apperr.Field("body", "Write a message.")
	}
	if _, err := s.store.Tickets.ByID(ctx, id); err != nil {
		return models.AdminTicketDetail{}, err
	}
	attachments, err := s.storeFiles(ctx, uploads)
	if err != nil {
		return models.AdminTicketDetail{}, err
	}
	err = s.store.InTx(ctx, func(tx *repositories.Store) error {
		ticket, err := tx.Tickets.Lock(ctx, id)
		if err != nil {
			return err
		}
		m, err := tx.Tickets.AddMessage(ctx, id, models.TicketMessage{
			AuthorID: actor.ID, AuthorKind: models.AuthorStaff, Body: body, Internal: in.Internal, Attachments: attachments,
		})
		if err != nil {
			return err
		}
		if in.Internal {
			return audit(ctx, tx, actor, "ticket.note_added", "ticket", id.String(), map[string]any{"number": ticket.Number})
		}
		ticket.LastMessageAt = m.CreatedAt
		ticket.Status = in.Status
		if ticket.Status == "" {
			ticket.Status = models.TicketAnswered
		}
		if ticket, err = tx.Tickets.Save(ctx, ticket); err != nil {
			return err
		}
		if err := tx.Outbox.Add(ctx, notification("ticket.answered", owner(ticket), ticket, map[string]string{"excerpt": excerpt(body)})); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "ticket.replied", "ticket", id.String(),
			map[string]any{"number": ticket.Number, "status": ticket.Status})
	})
	if err != nil {
		s.discardFiles(ctx, attachments)
		return models.AdminTicketDetail{}, err
	}
	return s.AdminGet(ctx, id)
}

func (s *Tickets) Update(ctx context.Context, actor *models.Actor, id uuid.UUID, in models.TicketUpdate) (models.AdminTicketDetail, error) {
	if in.AssignedTo != nil && !actor.Can(models.PermTicketsAssign) {
		return models.AdminTicketDetail{}, apperr.Forbidden("You cannot assign tickets.")
	}
	var assignee *uuid.UUID
	if in.AssignedTo != nil && *in.AssignedTo != "" {
		found, err := s.assignable(ctx, *in.AssignedTo)
		if err != nil {
			return models.AdminTicketDetail{}, err
		}
		assignee = &found
	}
	err := s.store.InTx(ctx, func(tx *repositories.Store) error {
		ticket, err := tx.Tickets.Lock(ctx, id)
		if err != nil {
			return err
		}
		before := ticket
		if in.Status != nil {
			ticket.Status = *in.Status
		}
		if in.Priority != nil {
			ticket.Priority = *in.Priority
		}
		if in.AssignedTo != nil {
			ticket.AssignedTo = assignee
		}
		if ticket, err = tx.Tickets.Save(ctx, ticket); err != nil {
			return err
		}
		return s.recordChanges(ctx, tx, actor, before, ticket)
	})
	if err != nil {
		return models.AdminTicketDetail{}, err
	}
	return s.AdminGet(ctx, id)
}

func (s *Tickets) recordChanges(ctx context.Context, tx *repositories.Store, actor *models.Actor, before, after models.Ticket) error {
	id := after.ID.String()
	if before.Status != after.Status {
		if err := addEvent(ctx, tx, after.ID, actor.ID, "status:"+after.Status); err != nil {
			return err
		}
		if err := tx.Outbox.Add(ctx, notification("ticket.status_changed", owner(after), after, nil)); err != nil {
			return err
		}
		if err := audit(ctx, tx, actor, "ticket.status_changed", "ticket", id,
			map[string]any{"number": after.Number, "from": before.Status, "to": after.Status}); err != nil {
			return err
		}
	}
	if before.Priority != after.Priority {
		if err := audit(ctx, tx, actor, "ticket.priority_changed", "ticket", id,
			map[string]any{"number": after.Number, "from": before.Priority, "to": after.Priority}); err != nil {
			return err
		}
	}
	if !equal(before.AssignedTo, after.AssignedTo) {
		if after.AssignedTo != nil && *after.AssignedTo != actor.ID {
			to := models.Recipient{Kind: "user", UserID: after.AssignedTo}
			if err := tx.Outbox.Add(ctx, notification("ticket.assigned", to, after, nil)); err != nil {
				return err
			}
		}
		return audit(ctx, tx, actor, "ticket.assigned", "ticket", id, map[string]any{"number": after.Number, "to": after.AssignedTo})
	}
	return nil
}

func (s *Tickets) assignable(ctx context.Context, raw string) (uuid.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return uuid.Nil, apperr.Field("assigned_to", "Must be a UUID.")
	}
	user, ok, err := s.users.FreshUser(ctx, id)
	if err != nil {
		return uuid.Nil, apperr.Unavailable(err)
	}
	staff := models.Actor{Perms: user.Permissions}
	if !ok || user.Status != "active" || !staff.Can(models.PermTicketsReply) {
		return uuid.Nil, apperr.Field("assigned_to", "This person cannot answer tickets.")
	}
	return id, nil
}

// --- Attachments ------------------------------------------------------------

func (s *Tickets) OpenAttachment(ctx context.Context, actor *models.Actor, id uuid.UUID) (models.Attachment, io.ReadSeekCloser, error) {
	a, err := s.store.Tickets.Attachment(ctx, id)
	if err != nil {
		return models.Attachment{}, nil, err
	}
	mine := a.OwnerID == actor.ID && !a.Internal
	if !mine && !actor.Can(models.PermTicketsView) {
		return models.Attachment{}, nil, apperr.NotFound("Attachment")
	}
	f, err := s.files.Open(ctx, a.StorageKey)
	return a.Attachment, f, storageError(err)
}

// storeFiles checks every file before it stores the first one.
func (s *Tickets) storeFiles(ctx context.Context, uploads []models.Upload) ([]models.Attachment, error) {
	if len(uploads) > maxFilesPerMessage {
		return nil, apperr.Field("files", "Attach at most 5 files.")
	}
	stored := make([]models.Attachment, len(uploads))
	contents := make([][]byte, len(uploads))
	for i, u := range uploads {
		data, err := readUpload(u, s.maxBytes)
		if err != nil {
			return nil, err
		}
		info, ok := sniff.Detect(u.Name, data)
		if !ok || info.Kind == "video" || info.Kind == "audio" {
			return nil, apperr.UnsupportedMedia(cleanName(u.Name) + " is not an accepted file type.")
		}
		id := uuid.Must(uuid.NewV7())
		contents[i] = data
		stored[i] = models.Attachment{
			ID: id, StorageKey: storageKey("attachments", id, info.Ext), OriginalName: cleanName(u.Name),
			MIMEType: info.MIME, SizeBytes: int64(len(data)),
		}
	}
	for i, a := range stored {
		if err := s.files.Put(ctx, a.StorageKey, bytes.NewReader(contents[i]), a.SizeBytes, a.MIMEType); err != nil {
			s.discardFiles(ctx, stored[:i])
			return nil, apperr.Unavailable(err)
		}
	}
	return stored, nil
}

func (s *Tickets) discardFiles(ctx context.Context, attachments []models.Attachment) {
	for _, a := range attachments {
		discard(ctx, s.files, a.StorageKey)
	}
}

// --- Helpers ----------------------------------------------------------------

func (s *Tickets) messages(ctx context.Context, ticket uuid.UUID, staff bool) ([]models.TicketMessage, error) {
	messages, err := s.store.Tickets.Messages(ctx, ticket, staff)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(messages))
	for i, m := range messages {
		ids[i] = m.AuthorID
	}
	names := lookup(ctx, s.users, ids)
	for i := range messages {
		messages[i].AuthorName = names[messages[i].AuthorID].DisplayName
	}
	return messages, nil
}

func (s *Tickets) withPeople(ctx context.Context, tickets []models.Ticket) []models.AdminTicket {
	ids := make([]uuid.UUID, 0, 2*len(tickets))
	for _, t := range tickets {
		ids = append(ids, t.UserID)
		if t.AssignedTo != nil {
			ids = append(ids, *t.AssignedTo)
		}
	}
	names := lookup(ctx, s.users, ids)
	out := make([]models.AdminTicket, len(tickets))
	for i, t := range tickets {
		out[i] = models.AdminTicket{Ticket: t, User: ref(names, t.UserID)}
		if t.AssignedTo != nil {
			assignee := ref(names, *t.AssignedTo)
			out[i].Assignee = &assignee
		}
	}
	return out
}

// addEvent puts a visible status change into the conversation.
func addEvent(ctx context.Context, tx *repositories.Store, ticket, actor uuid.UUID, body string) error {
	_, err := tx.Tickets.AddMessage(ctx, ticket, models.TicketMessage{AuthorID: actor, AuthorKind: models.AuthorEvent, Body: body})
	return err
}

func notification(kind string, to models.Recipient, t models.Ticket, extra map[string]string) models.Notification {
	payload := map[string]string{"ticket_id": t.ID.String(), "number": t.Number, "subject": t.Subject, "status": t.Status}
	for k, v := range extra {
		payload[k] = v
	}
	return models.Notification{Type: kind, Recipient: to, Payload: payload}
}

func owner(t models.Ticket) models.Recipient {
	return models.Recipient{Kind: "user", UserID: &t.UserID}
}

func excerpt(text string) string {
	runes := []rune(strings.Join(strings.Fields(text), " "))
	if len(runes) <= 200 {
		return string(runes)
	}
	return string(runes[:199]) + "…"
}

func equal(a, b *uuid.UUID) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// cleanName makes a client-supplied file name safe to show and to send in a header.
func cleanName(name string) string {
	name = filepath.Base(strings.ReplaceAll(name, `\`, "/"))
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`"<>:|?*/`, r) {
			return '_'
		}
		return r
	}, name)
	if runes := []rune(name); len(runes) > 120 {
		name = string(runes[len(runes)-120:]) // keep the extension
	}
	return name
}

func storageError(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, storage.ErrNotFound):
		return apperr.NotFound("File")
	default:
		return apperr.Unavailable(err)
	}
}
