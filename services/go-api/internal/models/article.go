package models

import (
	"time"

	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/richtext"
)

const (
	StatusDraft     = "draft"
	StatusScheduled = "scheduled"
	StatusPublished = "published"

	VisibilityPublic  = "public"
	VisibilityMembers = "members"
	VisibilityPrivate = "private"
)

type Category struct {
	ID           uuid.UUID `json:"id"`
	Name         string    `json:"name"`
	Slug         string    `json:"slug"`
	Description  string    `json:"description"`
	Position     int       `json:"position"`
	ArticleCount int64     `json:"article_count"`
}

type CategoryInput struct {
	Name        string `json:"name" binding:"required,max=80"`
	Slug        string `json:"slug" binding:"omitempty,slug,max=80"`
	Description string `json:"description" binding:"max=300"`
	Position    int    `json:"position" binding:"min=0,max=10000"`
}

type Tag struct {
	ID           uuid.UUID `json:"id"`
	Name         string    `json:"name"`
	Slug         string    `json:"slug"`
	ArticleCount int64     `json:"article_count"`
}

type TagInput struct {
	Name string `json:"name" binding:"required,max=50"`
	Slug string `json:"slug" binding:"omitempty,slug,max=80"`
}

// Term is a category or tag as shown on an article.
type Term struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
	Slug string    `json:"slug"`
}

type Price struct {
	Amount   string `json:"amount" binding:"required,price"`
	Currency string `json:"currency" binding:"required,len=3,uppercase"`
}

// Article is a full row with its category and tags.
type Article struct {
	ID              uuid.UUID
	Title           string
	Slug            string
	Excerpt         string
	ContentHTML     string
	TOC             []richtext.Heading
	CoverMediaID    *uuid.UUID
	Category        *Term
	Tags            []Term
	AuthorID        uuid.UUID
	Status          string
	Visibility      string
	Featured        bool
	Protected       bool
	Price           *Price
	ReadingMinutes  int
	ReadingOverride bool
	SEOTitle        string
	SEODescription  string
	SEOKeywords     string
	ViewCount       int64
	Version         int
	PublishedAt     *time.Time
	ScheduledAt     *time.Time
	CreatedAt       time.Time
	UpdatedAt       time.Time
	// For the current reader.
	Bookmarked bool
	Progress   int
}

type ArticleCard struct {
	ID             uuid.UUID  `json:"id"`
	Title          string     `json:"title"`
	Slug           string     `json:"slug"`
	Excerpt        string     `json:"excerpt"`
	CoverURL       string     `json:"cover_url"`
	Category       *Term      `json:"category"`
	Tags           []Term     `json:"tags"`
	Author         UserRef    `json:"author"`
	Visibility     string     `json:"visibility"`
	Locked         bool       `json:"locked"`
	Featured       bool       `json:"featured"`
	Price          *Price     `json:"price"`
	ReadingMinutes int        `json:"reading_minutes"`
	ViewCount      int64      `json:"view_count"`
	PublishedAt    *time.Time `json:"published_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
	Bookmarked     bool       `json:"bookmarked"`
	Progress       int        `json:"progress"`
}

type ArticleLink struct {
	Title string `json:"title"`
	Slug  string `json:"slug"`
}

type SEO struct {
	Title       string `json:"title" binding:"max=200"`
	Description string `json:"description" binding:"max=300"`
	Keywords    string `json:"keywords" binding:"max=300"`
}

// Protection tells the client which deterrents to apply. Access control has
// already happened when a client receives it.
type Protection struct {
	BlockSelection   bool       `json:"block_selection"`
	BlockContextMenu bool       `json:"block_context_menu"`
	BlockShortcuts   bool       `json:"block_shortcuts"`
	Watermark        *Watermark `json:"watermark"`
}

type Watermark struct {
	Text    string  `json:"text"`
	Opacity float64 `json:"opacity"`
}

type ArticleDetail struct {
	ArticleCard
	ContentHTML string             `json:"content_html"` // empty when locked
	TOC         []richtext.Heading `json:"toc"`
	SEO         SEO                `json:"seo"`
	Protection  *Protection        `json:"protection"`
	Previous    *ArticleLink       `json:"previous"`
	Next        *ArticleLink       `json:"next"`
	Related     []ArticleCard      `json:"related"`
}

type ArticleQuery struct {
	Page
	Search   string `form:"q" binding:"omitempty,max=100"`
	Category string `form:"category" binding:"omitempty,slug"`
	Tag      string `form:"tag" binding:"omitempty,slug"`
	Featured bool   `form:"featured"`
	Sort     string `form:"sort" binding:"omitempty,oneof=latest popular"`
}

type AdminArticleQuery struct {
	Page
	Search     string `form:"q" binding:"omitempty,max=100"`
	Status     string `form:"status" binding:"omitempty,oneof=draft scheduled published"`
	Visibility string `form:"visibility" binding:"omitempty,oneof=public members private"`
	CategoryID string `form:"category_id" binding:"omitempty,uuid"`
	Featured   *bool  `form:"featured"`
}

type ArticleInput struct {
	Title        string     `json:"title" binding:"required,max=200"`
	Slug         string     `json:"slug" binding:"omitempty,slug,max=80"`
	Excerpt      string     `json:"excerpt" binding:"max=500"`
	ContentHTML  string     `json:"content_html" binding:"max=2000000"`
	CoverMediaID *uuid.UUID `json:"cover_media_id"`
	CategoryID   *uuid.UUID `json:"category_id"`
	TagIDs       []string   `json:"tag_ids" binding:"max=20,dive,uuid"`
	Visibility   string     `json:"visibility" binding:"required,oneof=public members private"`
	Featured     bool       `json:"featured"`
	Protected    bool       `json:"protected"`
	Price        *Price     `json:"price"`
	// Nil lets the server estimate the time from the text.
	ReadingMinutes *int `json:"reading_minutes" binding:"omitempty,min=1,max=600"`
	SEO            SEO  `json:"seo"`
	// Version the editor started from. Zero skips the check for new articles.
	Version int `json:"version" binding:"min=0"`
}

type ScheduleInput struct {
	PublishAt time.Time `json:"publish_at" binding:"required"`
}

type AdminArticle struct {
	ArticleCard
	CoverMediaID    *uuid.UUID `json:"cover_media_id"`
	Status          string     `json:"status"`
	Protected       bool       `json:"protected"`
	ScheduledAt     *time.Time `json:"scheduled_at"`
	CreatedAt       time.Time  `json:"created_at"`
	Version         int        `json:"version"`
	ReadingOverride bool       `json:"reading_override"`
	SEO             SEO        `json:"seo"`
	ContentHTML     string     `json:"content_html,omitempty"`
}

type Media struct {
	ID           uuid.UUID `json:"id"`
	Kind         string    `json:"kind"`
	StorageKey   string    `json:"-"`
	OriginalName string    `json:"original_name"`
	MIMEType     string    `json:"mime_type"`
	SizeBytes    int64     `json:"size_bytes"`
	Width        *int      `json:"width"`
	Height       *int      `json:"height"`
	UploadedBy   uuid.UUID `json:"uploaded_by"`
	CreatedAt    time.Time `json:"created_at"`
	InUse        bool      `json:"in_use"`
	// Path is what belongs in article HTML, URL is signed and expires.
	Path string `json:"path"`
	URL  string `json:"url"`
}

type MediaQuery struct {
	Page
	Kind   string `form:"kind" binding:"omitempty,oneof=image video audio"`
	Search string `form:"q" binding:"omitempty,max=100"`
}

type HistoryItem struct {
	Article    ArticleCard `json:"article"`
	Progress   int         `json:"progress"`
	LastReadAt time.Time   `json:"last_read_at"`
}

type ProgressInput struct {
	Progress int `json:"progress" binding:"min=0,max=100"`
}
