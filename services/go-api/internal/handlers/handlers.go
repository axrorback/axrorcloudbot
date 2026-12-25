// Package handlers translates between HTTP and services. No business rules here.
package handlers

import (
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/middleware"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/services"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/validators"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
)

type Handlers struct {
	Articles  *services.Articles
	Media     *services.Media
	Tickets   *services.Tickets
	Content   *services.Content
	Dashboard *services.Dashboard
	Health    *services.Health
}

// respond sends the value, or the error when there is one.
func respond(c *gin.Context, status int, value any, err error) {
	if err != nil {
		middleware.Fail(c, err)
		return
	}
	c.JSON(status, value)
}

func done(c *gin.Context, err error) {
	if err != nil {
		middleware.Fail(c, err)
		return
	}
	c.Status(http.StatusNoContent)
	c.Writer.WriteHeaderNow()
}

func bind(c *gin.Context, target any, b binding.Binding) bool {
	if err := c.ShouldBindWith(target, b); err != nil {
		middleware.Fail(c, validators.Translate(err))
		return false
	}
	return true
}

func bindJSON(c *gin.Context, target any) bool  { return bind(c, target, binding.JSON) }
func bindQuery(c *gin.Context, target any) bool { return bind(c, target, binding.Query) }

// bindForm reads a multipart form with an optional list of files.
func bindForm(c *gin.Context, target any) ([]models.Upload, bool) {
	if err := c.Request.ParseMultipartForm(8 << 20); err != nil {
		middleware.Fail(c, validators.Translate(err))
		return nil, false
	}
	if !bind(c, target, binding.FormMultipart) {
		return nil, false
	}
	return uploads(c.Request.MultipartForm.File["files"]), true
}

func uploads(headers []*multipart.FileHeader) []models.Upload {
	out := make([]models.Upload, len(headers))
	for i, h := range headers {
		out[i] = models.Upload{Name: h.Filename, Size: h.Size, Open: func() (io.ReadCloser, error) { return h.Open() }}
	}
	return out
}

func pathID(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		middleware.Fail(c, apperr.NotFound("Resource"))
		return uuid.Nil, false
	}
	return id, true
}

func actor(c *gin.Context) *models.Actor { return middleware.Actor(c) }

func (h *Handlers) Live(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"status": "ok"}) }

func (h *Handlers) Ready(c *gin.Context) {
	if err := h.Health.Ready(c.Request.Context()); err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "error"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

// serveFile streams with range support. Files run in a sandbox without scripts,
// so even a disguised document cannot act on this origin.
func serveFile(c *gin.Context, f io.ReadSeekCloser, name, mimeType, disposition, cache string) {
	defer f.Close()
	h := c.Writer.Header()
	h.Set("Content-Type", mimeType)
	h.Set("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": name}))
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	h.Set("Cache-Control", cache)
	http.ServeContent(c.Writer, c.Request, "", time.Time{}, f)
}
