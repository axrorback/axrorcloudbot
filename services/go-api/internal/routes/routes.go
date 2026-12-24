// Package routes is the map of the HTTP API: who may call what, and how often.
package routes

import (
	"time"

	"github.com/gin-gonic/gin"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/config"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/handlers"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/middleware"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/validators"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/ratelimit"
)

const jsonLimit = 4 << 20

func New(cfg config.Config, h *handlers.Handlers, auth *middleware.Authenticator, limiter *ratelimit.Limiter) *gin.Engine {
	validators.Register()
	if cfg.Env != "development" {
		gin.SetMode(gin.ReleaseMode)
	}
	r := gin.New()
	r.HandleMethodNotAllowed = true
	r.RedirectTrailingSlash = false
	_ = r.SetTrustedProxies(nil) // middleware.ClientIP decides
	r.Use(middleware.Context, middleware.SecurityHeaders, middleware.CORS(cfg.CORSOrigins))
	r.NoRoute(func(c *gin.Context) { middleware.Fail(c, apperr.NotFound("Page")) })
	r.NoMethod(func(c *gin.Context) {
		middleware.Fail(c, &apperr.Error{Status: 405, Code: "method_not_allowed", Message: "Method not allowed."})
	})

	r.GET("/healthz", h.Live)
	r.GET("/readyz", h.Ready)

	limit := func(name string, n int, window time.Duration) gin.HandlerFunc {
		return middleware.RateLimit(limiter, name, n, window)
	}
	// Multipart bodies hold up to five attachments, or one media file, plus fields.
	formLimit := middleware.BodyLimit(max(5*cfg.Media.MaxAttachmentBytes, cfg.Media.MaxFileBytes, cfg.Media.MaxImageBytes) + 1<<20)
	jsonBody := middleware.BodyLimit(jsonLimit)

	// Images of one article load at once and carry their own signature.
	r.GET("/api/v1/media/:id", limit("media", 1200, time.Minute), h.ServeMedia)

	api := r.Group("/api/v1", auth.Optional(), limit("api", 300, time.Minute))
	api.GET("/home", h.Home)
	api.GET("/profile", h.Profile)
	api.GET("/links", h.Links)
	api.GET("/categories", h.Categories)
	api.GET("/tags", h.Tags)
	api.GET("/articles", h.ListArticles)
	// Bodies have a tighter limit, which slows down bulk copying.
	api.GET("/articles/:slug", limit("read", 60, time.Minute), h.ReadArticle)
	api.POST("/articles/:slug/view", limit("view", 60, time.Minute), h.RecordView)

	user := api.Group("", middleware.RequireUser)
	user.GET("/me/bookmarks", h.Bookmarks)
	user.PUT("/me/bookmarks/:id", h.AddBookmark)
	user.DELETE("/me/bookmarks/:id", h.RemoveBookmark)
	user.GET("/me/history", h.History)
	user.PUT("/me/history/:id", jsonBody, h.SaveProgress)
	user.DELETE("/me/history", h.ClearHistory)
	user.GET("/tickets", h.ListTickets)
	user.POST("/tickets", limit("ticket", 5, time.Hour), formLimit, h.CreateTicket)
	user.GET("/tickets/:id", h.GetTicket)
	user.POST("/tickets/:id/messages", limit("message", 30, time.Hour), formLimit, h.ReplyToTicket)
	user.POST("/tickets/:id/close", h.CloseTicket)
	user.GET("/attachments/:id", h.ServeAttachment)

	need := middleware.Require
	admin := api.Group("/admin")
	admin.GET("/dashboard", need(models.PermDashboard), h.DashboardOverview)

	write := admin.Group("", need(models.PermArticlesWrite))
	write.GET("/articles", h.AdminListArticles)
	write.POST("/articles", jsonBody, h.CreateArticle)
	write.GET("/articles/:id", h.AdminGetArticle)
	write.PUT("/articles/:id", jsonBody, h.UpdateArticle)
	write.GET("/articles/:id/preview", h.PreviewArticle)
	write.GET("/categories", h.AdminCategories)
	write.GET("/tags", h.AdminTags)

	publish := admin.Group("", need(models.PermArticlesPub))
	publish.POST("/articles/:id/publish", h.PublishArticle)
	publish.POST("/articles/:id/unpublish", h.UnpublishArticle)
	publish.POST("/articles/:id/schedule", jsonBody, h.ScheduleArticle)
	admin.DELETE("/articles/:id", need(models.PermArticlesDelete), h.DeleteArticle)

	taxonomy := admin.Group("", need(models.PermTaxonomy), jsonBody)
	taxonomy.POST("/categories", h.CreateCategory)
	taxonomy.PUT("/categories/:id", h.UpdateCategory)
	taxonomy.DELETE("/categories/:id", h.DeleteCategory)
	taxonomy.POST("/tags", h.CreateTag)
	taxonomy.PUT("/tags/:id", h.UpdateTag)
	taxonomy.DELETE("/tags/:id", h.DeleteTag)

	media := admin.Group("", need(models.PermArticlesWrite, models.PermContent))
	media.GET("/media", h.ListMedia)
	media.POST("/media", formLimit, h.UploadMedia)
	media.DELETE("/media/:id", h.DeleteMedia)

	content := admin.Group("", need(models.PermContent), jsonBody)
	content.PUT("/profile", h.SaveProfile)
	content.PUT("/links", h.SaveLinks)

	tickets := admin.Group("", need(models.PermTicketsView))
	tickets.GET("/tickets", h.AdminListTickets)
	tickets.GET("/tickets/:id", h.AdminGetTicket)
	reply := admin.Group("", need(models.PermTicketsReply))
	reply.POST("/tickets/:id/messages", formLimit, h.AdminReply)
	reply.PATCH("/tickets/:id", jsonBody, h.UpdateTicket)

	admin.GET("/users/:id/activity", need(models.PermUsersView), h.UserActivity)
	admin.GET("/activity-logs", need(models.PermLogs), h.ActivityLogs)
	admin.GET("/system/health", need(models.PermSystem), h.SystemHealth)
	admin.GET("/system/events", need(models.PermSystem), h.SystemEvents)
	admin.GET("/settings", need(models.PermSettings), h.GetSettings)
	admin.PUT("/settings", need(models.PermSettings), jsonBody, h.SaveSettings)
	return r
}
