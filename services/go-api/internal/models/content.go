package models

import (
	"time"

	"github.com/google/uuid"
)

// Profile is the public "about me" document, edited as a whole.
type Profile struct {
	FullName         string       `json:"full_name" binding:"required,max=120"`
	Headline         string       `json:"headline" binding:"max=200"`
	BioHTML          string       `json:"bio_html" binding:"max=200000"`
	AvatarMediaID    *uuid.UUID   `json:"avatar_media_id"`
	AvatarURL        string       `json:"avatar_url"`
	Location         string       `json:"location" binding:"max=120"`
	Email            string       `json:"email" binding:"omitempty,email,max=200"`
	TelegramUsername string       `json:"telegram_username" binding:"omitempty,max=64,tgusername"`
	Website          string       `json:"website" binding:"omitempty,weburl,max=500"`
	UpdatedAt        time.Time    `json:"updated_at"`
	Experiences      []Experience `json:"experiences" binding:"max=50,dive"`
	Education        []Education  `json:"education" binding:"max=30,dive"`
	Skills           []Skill      `json:"skills" binding:"max=200,dive"`
	Projects         []Project    `json:"projects" binding:"max=100,dive"`
}

type Experience struct {
	ID          uuid.UUID `json:"id"`
	Company     string    `json:"company" binding:"required,max=150"`
	Title       string    `json:"title" binding:"required,max=150"`
	Location    string    `json:"location" binding:"max=120"`
	URL         string    `json:"url" binding:"omitempty,weburl,max=500"`
	StartedOn   string    `json:"started_on" binding:"required,datetime=2006-01-02"`
	EndedOn     *string   `json:"ended_on" binding:"omitempty,datetime=2006-01-02"`
	Description string    `json:"description" binding:"max=5000"`
}

type Education struct {
	ID          uuid.UUID `json:"id"`
	Institution string    `json:"institution" binding:"required,max=200"`
	Degree      string    `json:"degree" binding:"max=150"`
	Field       string    `json:"field" binding:"max=150"`
	StartYear   int       `json:"start_year" binding:"required,min=1950,max=2100"`
	EndYear     *int      `json:"end_year" binding:"omitempty,min=1950,max=2100"`
	Description string    `json:"description" binding:"max=3000"`
}

type Skill struct {
	ID    uuid.UUID `json:"id"`
	Name  string    `json:"name" binding:"required,max=80"`
	Kind  string    `json:"kind" binding:"required,oneof=language technology skill"`
	Level *int      `json:"level" binding:"omitempty,min=1,max=5"`
}

type Project struct {
	ID           uuid.UUID  `json:"id"`
	Title        string     `json:"title" binding:"required,max=150"`
	Summary      string     `json:"summary" binding:"max=2000"`
	URL          string     `json:"url" binding:"omitempty,weburl,max=500"`
	RepoURL      string     `json:"repo_url" binding:"omitempty,weburl,max=500"`
	Technologies []string   `json:"technologies" binding:"max=30,dive,required,max=50"`
	ImageMediaID *uuid.UUID `json:"image_media_id"`
	ImageURL     string     `json:"image_url"`
	Featured     bool       `json:"featured"`
}

type Link struct {
	ID          uuid.UUID `json:"id"`
	Title       string    `json:"title" binding:"required,max=100"`
	URL         string    `json:"url" binding:"required,weburl,max=500"`
	Kind        string    `json:"kind" binding:"required,oneof=github linkedin website telegram youtube x instagram project other"`
	Description string    `json:"description" binding:"max=300"`
}

type LinksInput struct {
	Items []Link `json:"items" binding:"max=100,dive"`
}

// Update is one entry of the "recent updates" feed.
type Update struct {
	Kind  string    `json:"kind"` // article, project or link
	Title string    `json:"title"`
	Slug  string    `json:"slug"` // articles only
	URL   string    `json:"url"`
	At    time.Time `json:"at"`
}

type ProfileSummary struct {
	FullName  string `json:"full_name"`
	Headline  string `json:"headline"`
	AvatarURL string `json:"avatar_url"`
	Location  string `json:"location"`
}

type Home struct {
	Profile  ProfileSummary `json:"profile"`
	Featured []ArticleCard  `json:"featured"`
	Latest   []ArticleCard  `json:"latest"`
	Projects []Project      `json:"projects"`
	Updates  []Update       `json:"updates"`
}

// Settings are the runtime options an administrator can change.
type Settings struct {
	BlockSelection    bool    `json:"block_selection"`
	BlockContextMenu  bool    `json:"block_context_menu"`
	BlockShortcuts    bool    `json:"block_shortcuts"`
	WatermarkEnabled  bool    `json:"watermark_enabled"`
	WatermarkTemplate string  `json:"watermark_template" binding:"max=120"`
	WatermarkOpacity  float64 `json:"watermark_opacity" binding:"min=0.02,max=0.3"`
}

func DefaultSettings() Settings {
	return Settings{
		BlockSelection: true, BlockContextMenu: true, BlockShortcuts: true,
		WatermarkEnabled: true, WatermarkTemplate: "{name} · {id} · {date}", WatermarkOpacity: 0.07,
	}
}
