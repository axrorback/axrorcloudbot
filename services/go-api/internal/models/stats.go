package models

import (
	"time"

	"github.com/google/uuid"
)

type ArticleStats struct {
	Total      int64 `json:"total"`
	Published  int64 `json:"published"`
	Draft      int64 `json:"draft"`
	Scheduled  int64 `json:"scheduled"`
	Views      int64 `json:"views"`        // all time
	ViewsInRef int64 `json:"views_period"` // within the requested days
}

type TicketStats struct {
	Total    int64            `json:"total"`
	New      int64            `json:"new"`
	Pending  int64            `json:"pending"`
	Answered int64            `json:"answered"`
	ByStatus map[string]int64 `json:"by_status"`
}

type PopularArticle struct {
	ID    uuid.UUID `json:"id"`
	Title string    `json:"title"`
	Slug  string    `json:"slug"`
	Views int64     `json:"views"`
}

type Dashboard struct {
	Days           int              `json:"days"`
	Users          *UserStats       `json:"users"` // null when Django did not answer
	Articles       ArticleStats     `json:"articles"`
	Tickets        TicketStats      `json:"tickets"`
	ViewsPerDay    []DayCount       `json:"views_per_day"`
	TicketsPerDay  []DayCount       `json:"tickets_per_day"`
	Popular        []PopularArticle `json:"popular"`
	RecentActivity []Activity       `json:"recent_activity"` // empty without logs.view
}

type UserActivity struct {
	Tickets        []Ticket      `json:"tickets"`
	TicketCount    int64         `json:"ticket_count"`
	Reading        []HistoryItem `json:"reading"`
	ReadingCount   int64         `json:"reading_count"`
	BookmarkCount  int64         `json:"bookmark_count"`
	LastArticleAt  *time.Time    `json:"last_article_at"`
	CompletedCount int64         `json:"completed_count"`
}

type ServiceHealth struct {
	Name      string `json:"name"`
	Status    string `json:"status"` // ok, degraded, error or disabled
	LatencyMS int64  `json:"latency_ms"`
	Detail    string `json:"detail"`
}

type Usage struct {
	UsedBytes  uint64  `json:"used_bytes"`
	TotalBytes uint64  `json:"total_bytes"`
	Percent    float64 `json:"percent"`
}

type BackupStatus struct {
	Enabled        bool       `json:"enabled"`
	State          string     `json:"state"`
	Error          *string    `json:"error"`
	StartedAt      *time.Time `json:"started_at"`
	FinishedAt     *time.Time `json:"finished_at"`
	LastSuccessAt  *time.Time `json:"last_success_at"`
	LastVerifiedAt *time.Time `json:"last_verified_at"`
	NextRunAt      *time.Time `json:"next_run_at"`
	File           string     `json:"file"`
	SizeBytes      int64      `json:"size_bytes"`
	Encrypted      bool       `json:"encrypted"`
	Offsite        bool       `json:"offsite"`
	RetentionDays  int        `json:"retention_days"`
}

type SystemHealth struct {
	CheckedAt         time.Time       `json:"checked_at"`
	Services          []ServiceHealth `json:"services"`
	Backup            BackupStatus    `json:"backup"`
	DatabaseSizeBytes int64           `json:"database_size_bytes"`
	CPUPercent        float64         `json:"cpu_percent"`
	Memory            Usage           `json:"memory"`
	Disk              Usage           `json:"disk"`
	UptimeSeconds     int64           `json:"uptime_seconds"`
	RecentErrors      []SystemEvent   `json:"recent_errors"`
	RecentEvents      []SystemEvent   `json:"recent_events"`
}

// Notification is a message for the bot. Contract: ARCHITECTURE.md section 5.
type Notification struct {
	ID        uuid.UUID         `json:"id"`
	Type      string            `json:"type"`
	Recipient Recipient         `json:"recipient"`
	Payload   map[string]string `json:"payload"`
}

type Recipient struct {
	Kind   string     `json:"kind"` // admin or user
	UserID *uuid.UUID `json:"user_id,omitempty"`
}
