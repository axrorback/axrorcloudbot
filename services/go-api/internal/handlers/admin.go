package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/middleware"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
)

func (h *Handlers) DashboardOverview(c *gin.Context) {
	var q struct {
		Days int `form:"days" binding:"omitempty,oneof=7 30 90"`
	}
	if !bindQuery(c, &q) {
		return
	}
	if q.Days == 0 {
		q.Days = 30
	}
	out, err := h.Dashboard.Overview(c.Request.Context(), actor(c), q.Days)
	respond(c, http.StatusOK, out, err)
}

// --- Articles ---------------------------------------------------------------

func (h *Handlers) AdminListArticles(c *gin.Context) {
	var q models.AdminArticleQuery
	if !bindQuery(c, &q) {
		return
	}
	out, err := h.Articles.AdminList(c.Request.Context(), q)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) AdminGetArticle(c *gin.Context) {
	if id, ok := pathID(c); ok {
		out, err := h.Articles.AdminGet(c.Request.Context(), id)
		respond(c, http.StatusOK, out, err)
	}
}

func (h *Handlers) PreviewArticle(c *gin.Context) {
	if id, ok := pathID(c); ok {
		out, err := h.Articles.Preview(c.Request.Context(), actor(c), id)
		respond(c, http.StatusOK, out, err)
	}
}

func (h *Handlers) CreateArticle(c *gin.Context) {
	var in models.ArticleInput
	if !bindJSON(c, &in) {
		return
	}
	out, err := h.Articles.Create(c.Request.Context(), actor(c), in)
	respond(c, http.StatusCreated, out, err)
}

func (h *Handlers) UpdateArticle(c *gin.Context) {
	var in models.ArticleInput
	id, ok := pathID(c)
	if !ok || !bindJSON(c, &in) {
		return
	}
	out, err := h.Articles.Update(c.Request.Context(), actor(c), id, in)
	respond(c, http.StatusOK, out, err)
}

// changed answers a state change with the article as it is now.
func (h *Handlers) changed(c *gin.Context, id uuid.UUID, err error) {
	if err != nil {
		middleware.Fail(c, err)
		return
	}
	out, err := h.Articles.AdminGet(c.Request.Context(), id)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) PublishArticle(c *gin.Context) {
	if id, ok := pathID(c); ok {
		h.changed(c, id, h.Articles.Publish(c.Request.Context(), actor(c), id))
	}
}

func (h *Handlers) UnpublishArticle(c *gin.Context) {
	if id, ok := pathID(c); ok {
		h.changed(c, id, h.Articles.Unpublish(c.Request.Context(), actor(c), id))
	}
}

func (h *Handlers) ScheduleArticle(c *gin.Context) {
	var in models.ScheduleInput
	if id, ok := pathID(c); ok && bindJSON(c, &in) {
		h.changed(c, id, h.Articles.Schedule(c.Request.Context(), actor(c), id, in.PublishAt))
	}
}

func (h *Handlers) DeleteArticle(c *gin.Context) {
	if id, ok := pathID(c); ok {
		done(c, h.Articles.Delete(c.Request.Context(), actor(c), id))
	}
}

// --- Categories and tags ----------------------------------------------------

func (h *Handlers) AdminCategories(c *gin.Context) {
	out, err := h.Articles.Categories(c.Request.Context(), true)
	respond(c, http.StatusOK, gin.H{"items": out}, err)
}

func (h *Handlers) AdminTags(c *gin.Context) {
	out, err := h.Articles.Tags(c.Request.Context(), true)
	respond(c, http.StatusOK, gin.H{"items": out}, err)
}

func (h *Handlers) CreateCategory(c *gin.Context) { h.saveCategory(c, uuid.Nil, http.StatusCreated) }

func (h *Handlers) UpdateCategory(c *gin.Context) {
	if id, ok := pathID(c); ok {
		h.saveCategory(c, id, http.StatusOK)
	}
}

func (h *Handlers) saveCategory(c *gin.Context, id uuid.UUID, status int) {
	var in models.CategoryInput
	if !bindJSON(c, &in) {
		return
	}
	id, err := h.Articles.SaveCategory(c.Request.Context(), actor(c), id, in)
	respond(c, status, gin.H{"id": id}, err)
}

func (h *Handlers) CreateTag(c *gin.Context) { h.saveTag(c, uuid.Nil, http.StatusCreated) }

func (h *Handlers) UpdateTag(c *gin.Context) {
	if id, ok := pathID(c); ok {
		h.saveTag(c, id, http.StatusOK)
	}
}

func (h *Handlers) saveTag(c *gin.Context, id uuid.UUID, status int) {
	var in models.TagInput
	if !bindJSON(c, &in) {
		return
	}
	id, err := h.Articles.SaveTag(c.Request.Context(), actor(c), id, in)
	respond(c, status, gin.H{"id": id}, err)
}

func (h *Handlers) DeleteCategory(c *gin.Context) {
	if id, ok := pathID(c); ok {
		done(c, h.Articles.DeleteCategory(c.Request.Context(), actor(c), id))
	}
}

func (h *Handlers) DeleteTag(c *gin.Context) {
	if id, ok := pathID(c); ok {
		done(c, h.Articles.DeleteTag(c.Request.Context(), actor(c), id))
	}
}

// --- Media ------------------------------------------------------------------

func (h *Handlers) ListMedia(c *gin.Context) {
	var q models.MediaQuery
	if !bindQuery(c, &q) {
		return
	}
	out, err := h.Media.List(c.Request.Context(), q)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) UploadMedia(c *gin.Context) {
	var none struct{}
	files, ok := bindForm(c, &none)
	if !ok {
		return
	}
	if len(files) != 1 {
		middleware.Fail(c, apperr.Field("files", "Send exactly one file."))
		return
	}
	out, err := h.Media.Upload(c.Request.Context(), actor(c), files[0])
	respond(c, http.StatusCreated, out, err)
}

func (h *Handlers) DeleteMedia(c *gin.Context) {
	if id, ok := pathID(c); ok {
		done(c, h.Media.Delete(c.Request.Context(), actor(c), id))
	}
}

// --- Tickets ----------------------------------------------------------------

func (h *Handlers) AdminListTickets(c *gin.Context) {
	var q models.AdminTicketQuery
	if !bindQuery(c, &q) {
		return
	}
	out, err := h.Tickets.AdminList(c.Request.Context(), actor(c), q)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) AdminGetTicket(c *gin.Context) {
	if id, ok := pathID(c); ok {
		out, err := h.Tickets.AdminGet(c.Request.Context(), id)
		respond(c, http.StatusOK, out, err)
	}
}

func (h *Handlers) AdminReply(c *gin.Context) {
	id, ok := pathID(c)
	if !ok {
		return
	}
	var in models.StaffMessageInput
	files, ok := bindForm(c, &in)
	if !ok {
		return
	}
	out, err := h.Tickets.StaffReply(c.Request.Context(), actor(c), id, in, files)
	respond(c, http.StatusCreated, out, err)
}

func (h *Handlers) UpdateTicket(c *gin.Context) {
	var in models.TicketUpdate
	if id, ok := pathID(c); ok && bindJSON(c, &in) {
		out, err := h.Tickets.Update(c.Request.Context(), actor(c), id, in)
		respond(c, http.StatusOK, out, err)
	}
}

// --- Site content, settings, logs and health --------------------------------

func (h *Handlers) SaveProfile(c *gin.Context) {
	var in models.Profile
	if !bindJSON(c, &in) {
		return
	}
	out, err := h.Content.SaveProfile(c.Request.Context(), actor(c), in)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) SaveLinks(c *gin.Context) {
	var in models.LinksInput
	if !bindJSON(c, &in) {
		return
	}
	out, err := h.Content.SaveLinks(c.Request.Context(), actor(c), in.Items)
	respond(c, http.StatusOK, gin.H{"items": out}, err)
}

func (h *Handlers) GetSettings(c *gin.Context) {
	out, err := h.Content.Settings(c.Request.Context())
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) SaveSettings(c *gin.Context) {
	var in models.Settings
	if !bindJSON(c, &in) {
		return
	}
	out, err := h.Content.SaveSettings(c.Request.Context(), actor(c), in)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) UserActivity(c *gin.Context) {
	if id, ok := pathID(c); ok {
		out, err := h.Content.UserActivity(c.Request.Context(), actor(c), id)
		respond(c, http.StatusOK, out, err)
	}
}

func (h *Handlers) ActivityLogs(c *gin.Context) {
	var q models.ActivityFilter
	if !bindQuery(c, &q) {
		return
	}
	out, err := h.Dashboard.Activity(c.Request.Context(), q)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) SystemEvents(c *gin.Context) {
	var q models.SystemEventFilter
	if !bindQuery(c, &q) {
		return
	}
	out, err := h.Dashboard.Events(c.Request.Context(), q)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) SystemHealth(c *gin.Context) {
	out, err := h.Health.Report(c.Request.Context())
	respond(c, http.StatusOK, out, err)
}
