package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/middleware"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

func (h *Handlers) Home(c *gin.Context) {
	out, err := h.Content.Home(c.Request.Context(), actor(c))
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) Profile(c *gin.Context) {
	out, err := h.Content.Profile(c.Request.Context())
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) Links(c *gin.Context) {
	out, err := h.Content.Links(c.Request.Context())
	respond(c, http.StatusOK, gin.H{"items": out}, err)
}

func (h *Handlers) Categories(c *gin.Context) {
	out, err := h.Articles.Categories(c.Request.Context(), false)
	respond(c, http.StatusOK, gin.H{"items": out}, err)
}

func (h *Handlers) Tags(c *gin.Context) {
	out, err := h.Articles.Tags(c.Request.Context(), false)
	respond(c, http.StatusOK, gin.H{"items": out}, err)
}

func (h *Handlers) ListArticles(c *gin.Context) {
	var q models.ArticleQuery
	if !bindQuery(c, &q) {
		return
	}
	out, err := h.Articles.List(c.Request.Context(), actor(c), q)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) ReadArticle(c *gin.Context) {
	out, err := h.Articles.Read(c.Request.Context(), actor(c), c.Param("slug"))
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) RecordView(c *gin.Context) {
	done(c, h.Articles.RecordView(c.Request.Context(), actor(c), c.Param("slug"), middleware.ClientIP(c), c.GetHeader("User-Agent")))
}

func (h *Handlers) ServeMedia(c *gin.Context) {
	id, ok := pathID(c)
	if !ok {
		return
	}
	m, f, err := h.Media.Open(c.Request.Context(), id, c.Query("exp"), c.Query("sig"))
	if err != nil {
		middleware.Fail(c, err)
		return
	}
	// The address changes when the signature does, so browsers may cache it.
	serveFile(c, f, m.OriginalName, m.MIMEType, "inline", "private, max-age=3600, immutable")
}

func (h *Handlers) Bookmarks(c *gin.Context) {
	var page models.Page
	if !bindQuery(c, &page) {
		return
	}
	out, err := h.Articles.Bookmarks(c.Request.Context(), actor(c), page)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) AddBookmark(c *gin.Context)    { h.setBookmark(c, true) }
func (h *Handlers) RemoveBookmark(c *gin.Context) { h.setBookmark(c, false) }

func (h *Handlers) setBookmark(c *gin.Context, on bool) {
	if id, ok := pathID(c); ok {
		done(c, h.Articles.SetBookmark(c.Request.Context(), actor(c), id, on))
	}
}

func (h *Handlers) History(c *gin.Context) {
	var page models.Page
	if !bindQuery(c, &page) {
		return
	}
	out, err := h.Articles.History(c.Request.Context(), actor(c), page)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) SaveProgress(c *gin.Context) {
	var in models.ProgressInput
	id, ok := pathID(c)
	if ok && bindJSON(c, &in) {
		done(c, h.Articles.SaveProgress(c.Request.Context(), actor(c), id, in.Progress))
	}
}

func (h *Handlers) ClearHistory(c *gin.Context) {
	done(c, h.Articles.ClearHistory(c.Request.Context(), actor(c)))
}

func (h *Handlers) ListTickets(c *gin.Context) {
	var q models.TicketQuery
	if !bindQuery(c, &q) {
		return
	}
	out, err := h.Tickets.List(c.Request.Context(), actor(c), q)
	respond(c, http.StatusOK, out, err)
}

func (h *Handlers) CreateTicket(c *gin.Context) {
	var in models.TicketInput
	files, ok := bindForm(c, &in)
	if !ok {
		return
	}
	out, err := h.Tickets.Create(c.Request.Context(), actor(c), in, files)
	respond(c, http.StatusCreated, out, err)
}

func (h *Handlers) GetTicket(c *gin.Context) {
	if id, ok := pathID(c); ok {
		out, err := h.Tickets.Get(c.Request.Context(), actor(c), id)
		respond(c, http.StatusOK, out, err)
	}
}

func (h *Handlers) ReplyToTicket(c *gin.Context) {
	id, ok := pathID(c)
	if !ok {
		return
	}
	var in models.MessageInput
	files, ok := bindForm(c, &in)
	if !ok {
		return
	}
	out, err := h.Tickets.UserReply(c.Request.Context(), actor(c), id, in, files)
	respond(c, http.StatusCreated, out, err)
}

func (h *Handlers) CloseTicket(c *gin.Context) {
	if id, ok := pathID(c); ok {
		out, err := h.Tickets.UserClose(c.Request.Context(), actor(c), id)
		respond(c, http.StatusOK, out, err)
	}
}

func (h *Handlers) ServeAttachment(c *gin.Context) {
	id, ok := pathID(c)
	if !ok {
		return
	}
	a, f, err := h.Tickets.OpenAttachment(c.Request.Context(), actor(c), id)
	if err != nil {
		middleware.Fail(c, err)
		return
	}
	serveFile(c, f, a.OriginalName, a.MIMEType, "attachment", "private, no-store")
}
