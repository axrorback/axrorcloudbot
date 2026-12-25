package repositories

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

type Tickets struct{ db querier }

const ticketColumns = `id, number, user_id, subject, category, status, priority, assigned_to, created_at, updated_at,
	last_message_at, closed_at`

func (r Tickets) Create(ctx context.Context, user uuid.UUID, in models.TicketInput) (models.Ticket, error) {
	return r.one(ctx, `INSERT INTO tickets (id, user_id, subject, category, priority) VALUES ($1,$2,$3,$4,$5)
		RETURNING `+ticketColumns, uuid.Must(uuid.NewV7()), user, in.Subject, in.Category, in.Priority)
}

func (r Tickets) ByID(ctx context.Context, id uuid.UUID) (models.Ticket, error) {
	return r.one(ctx, "SELECT "+ticketColumns+" FROM tickets WHERE id=$1", id)
}

// Lock reads a ticket and holds it until the transaction ends.
func (r Tickets) Lock(ctx context.Context, id uuid.UUID) (models.Ticket, error) {
	return r.one(ctx, "SELECT "+ticketColumns+" FROM tickets WHERE id=$1 FOR UPDATE", id)
}

func (r Tickets) one(ctx context.Context, sql string, args ...any) (models.Ticket, error) {
	rows, err := r.db.Query(ctx, sql, args...)
	if err != nil {
		return models.Ticket{}, translate(err, "Ticket")
	}
	t, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[models.Ticket])
	return t, translate(err, "Ticket")
}

func (r Tickets) CountUnfinished(ctx context.Context, user uuid.UUID) (n int, err error) {
	err = r.db.QueryRow(ctx, "SELECT count(*) FROM tickets WHERE user_id=$1 AND status NOT IN ('closed','rejected')", user).Scan(&n)
	return n, translate(err, "Ticket")
}

func (r Tickets) ListForUser(ctx context.Context, user uuid.UUID, q models.TicketQuery) ([]models.Ticket, int64, error) {
	var f filter
	f.add("user_id = ?", user)
	if q.Status != "" {
		f.add("status = ?", q.Status)
	}
	return r.page(ctx, f, q.Page)
}

// ListAdmin filters the queue. matchingUsers are the authors found for q.Search.
func (r Tickets) ListAdmin(ctx context.Context, q models.AdminTicketQuery, me uuid.UUID, matchingUsers []uuid.UUID) ([]models.Ticket, int64, error) {
	var f filter
	switch q.Status {
	case "":
	case "open":
		f.add("status NOT IN ('answered','closed','rejected')")
	default:
		f.add("status = ?", q.Status)
	}
	if q.Category != "" {
		f.add("category = ?", q.Category)
	}
	if q.Priority != "" {
		f.add("priority = ?", q.Priority)
	}
	switch q.Assignee {
	case "":
	case "me":
		f.add("assigned_to = ?", me)
	case "none":
		f.add("assigned_to IS NULL")
	default:
		f.add("assigned_to = ?::uuid", q.Assignee)
	}
	if q.UserID != "" {
		f.add("user_id = ?::uuid", q.UserID)
	}
	if q.Search != "" {
		pattern := likePattern(q.Search)
		if matchingUsers == nil {
			matchingUsers = []uuid.UUID{}
		}
		f.add("(number ILIKE ? OR subject ILIKE ? OR user_id = ANY(?))", pattern, pattern, matchingUsers)
	}
	return r.page(ctx, f, q.Page)
}

func (r Tickets) page(ctx context.Context, f filter, page models.Page) ([]models.Ticket, int64, error) {
	var total int64
	if err := r.db.QueryRow(ctx, "SELECT count(*) FROM tickets"+f.where(), f.args...).Scan(&total); err != nil {
		return nil, 0, translate(err, "Ticket")
	}
	rows, err := r.db.Query(ctx, "SELECT "+ticketColumns+" FROM tickets"+f.where()+
		" ORDER BY last_message_at DESC, id LIMIT "+f.arg(page.Limit())+" OFFSET "+f.arg(page.Offset()), f.args...)
	if err != nil {
		return nil, 0, translate(err, "Ticket")
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[models.Ticket])
	return items, total, translate(err, "Ticket")
}

// Save writes the mutable fields of a ticket.
func (r Tickets) Save(ctx context.Context, t models.Ticket) (models.Ticket, error) {
	return r.one(ctx, `UPDATE tickets SET status=$2, priority=$3, assigned_to=$4, last_message_at=$5, updated_at=now(),
			closed_at = CASE WHEN $2 IN ('closed','rejected') THEN coalesce(closed_at, now()) END
		WHERE id=$1 RETURNING `+ticketColumns, t.ID, t.Status, t.Priority, t.AssignedTo, t.LastMessageAt)
}

func (r Tickets) AddMessage(ctx context.Context, ticket uuid.UUID, m models.TicketMessage) (models.TicketMessage, error) {
	m.ID = uuid.Must(uuid.NewV7())
	err := r.db.QueryRow(ctx, `INSERT INTO ticket_messages (id, ticket_id, author_id, author_kind, body, internal)
		VALUES ($1,$2,$3,$4,$5,$6) RETURNING created_at`, m.ID, ticket, m.AuthorID, m.AuthorKind, m.Body, m.Internal).Scan(&m.CreatedAt)
	if err != nil {
		return m, translate(err, "Message")
	}
	batch := &pgx.Batch{}
	for _, a := range m.Attachments {
		batch.Queue(`INSERT INTO attachments (id, message_id, storage_key, original_name, mime_type, size_bytes)
			VALUES ($1,$2,$3,$4,$5,$6)`, a.ID, m.ID, a.StorageKey, a.OriginalName, a.MIMEType, a.SizeBytes)
	}
	if batch.Len() > 0 {
		err = r.db.SendBatch(ctx, batch).Close()
	}
	return m, translate(err, "Attachment")
}

// Messages returns the conversation. Internal notes are left out unless asked for.
func (r Tickets) Messages(ctx context.Context, ticket uuid.UUID, withInternal bool) ([]models.TicketMessage, error) {
	rows, err := r.db.Query(ctx, `SELECT id, author_id, author_kind, body, internal, created_at FROM ticket_messages
		WHERE ticket_id=$1 AND ($2 OR NOT internal) ORDER BY created_at, id`, ticket, withInternal)
	if err != nil {
		return nil, translate(err, "Message")
	}
	messages, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (m models.TicketMessage, err error) {
		m.Attachments = []models.Attachment{}
		err = row.Scan(&m.ID, &m.AuthorID, &m.AuthorKind, &m.Body, &m.Internal, &m.CreatedAt)
		return m, err
	})
	if err != nil {
		return nil, translate(err, "Message")
	}
	rows, err = r.db.Query(ctx, `SELECT a.id, a.message_id, a.storage_key, a.original_name, a.mime_type, a.size_bytes
		FROM attachments a JOIN ticket_messages m ON m.id = a.message_id WHERE m.ticket_id=$1 ORDER BY a.created_at, a.id`, ticket)
	if err != nil {
		return nil, translate(err, "Attachment")
	}
	attachments, err := pgx.CollectRows(rows, pgx.RowToStructByPos[models.Attachment])
	if err != nil {
		return nil, translate(err, "Attachment")
	}
	index := make(map[uuid.UUID]int, len(messages))
	for i, m := range messages {
		index[m.ID] = i
	}
	for _, a := range attachments {
		if i, ok := index[a.MessageID]; ok {
			messages[i].Attachments = append(messages[i].Attachments, a)
		}
	}
	return messages, nil
}

type AttachmentAccess struct {
	models.Attachment
	OwnerID  uuid.UUID
	Internal bool
}

func (r Tickets) Attachment(ctx context.Context, id uuid.UUID) (a AttachmentAccess, err error) {
	err = r.db.QueryRow(ctx, `SELECT a.id, a.message_id, a.storage_key, a.original_name, a.mime_type, a.size_bytes,
			t.user_id, m.internal
		FROM attachments a JOIN ticket_messages m ON m.id = a.message_id JOIN tickets t ON t.id = m.ticket_id
		WHERE a.id=$1`, id).Scan(&a.ID, &a.MessageID, &a.StorageKey, &a.OriginalName, &a.MIMEType, &a.SizeBytes, &a.OwnerID, &a.Internal)
	return a, translate(err, "Attachment")
}
