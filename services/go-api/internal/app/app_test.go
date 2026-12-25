package app_test

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/testutil"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/workers"
)

var path = testutil.Path

var editorPerms = []string{
	models.PermArticlesWrite, models.PermArticlesPub, models.PermArticlesDelete, models.PermTaxonomy, models.PermContent,
}

var supportPerms = []string{models.PermTicketsView, models.PermTicketsReply, models.PermTicketsAssign}

type object = map[string]any

func pngFile(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 8, 6))); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func article(title, visibility string) object {
	return object{
		"title": title, "excerpt": "Short text", "content_html": "<h2>Intro</h2><p>Secretword body</p>",
		"visibility": visibility, "protected": true, "tag_ids": []string{},
	}
}

func publish(t *testing.T, editor *testutil.Client, in object) models.AdminArticle {
	t.Helper()
	var a models.AdminArticle
	editor.Post(path("/admin/articles"), in).Want(201).Into(&a)
	editor.Post(path("/admin/articles/%s/publish", a.ID), nil).Want(200).Into(&a)
	return a
}

func TestArticleVisibility(t *testing.T) {
	env := testutil.New(t)
	editor := env.As("Editor", editorPerms...)
	reader, guest := env.As("Reader"), env.Anonymous()

	open := publish(t, editor, article("Open", "public"))
	members := publish(t, editor, article("Members", "members"))
	private := publish(t, editor, article("Private", "private"))
	var draft models.AdminArticle
	editor.Post(path("/admin/articles"), article("Draft", "public")).Want(201).Into(&draft)

	var list models.List[models.ArticleCard]
	guest.Get(path("/articles")).Want(200).Into(&list)
	if list.Total != 2 {
		t.Fatalf("guest sees %d articles, want 2", list.Total)
	}
	for _, hidden := range []string{private.Slug, draft.Slug} {
		guest.Get(path("/articles/%s", hidden)).Want(404)
		reader.Get(path("/articles/%s", hidden)).Want(404)
		editor.Get(path("/articles/%s", hidden)).Want(404)
	}

	res := guest.Get(path("/articles/%s", members.Slug)).Want(200)
	if bytes.Contains(res.Body, []byte("Secretword")) {
		t.Fatal("the body of a members-only article reached a guest")
	}
	var detail models.ArticleDetail
	res.Into(&detail)
	if !detail.Locked || detail.ContentHTML != "" || len(detail.TOC) != 0 || detail.Protection != nil {
		t.Errorf("locked article leaks data: %+v", detail)
	}
	reader.Get(path("/articles/%s", members.Slug)).Want(200).Into(&detail)
	if detail.Locked || !strings.Contains(detail.ContentHTML, "Secretword") || detail.Protection == nil {
		t.Errorf("reader should get the article: %+v", detail)
	}
	if detail.Previous == nil || detail.Previous.Slug != open.Slug || detail.Next != nil {
		t.Errorf("neighbours = %+v %+v", detail.Previous, detail.Next)
	}

	// The text of locked articles must not be discoverable through search.
	guest.Get(path("/articles?q=secretw")).Want(200).Into(&list)
	if list.Total != 1 || list.Items[0].ID != open.ID {
		t.Errorf("guest search found %d", list.Total)
	}
	reader.Get(path("/articles?q=secretw")).Want(200).Into(&list)
	if list.Total != 2 {
		t.Errorf("reader search found %d", list.Total)
	}
	guest.Get(path("/articles?q=%s", "%27%26%7C%21%3A*()")).Want(200)

	guest.Post(path("/articles/%s/view", members.Slug), nil).Want(404)
	reader.Put(path("/me/bookmarks/%s", private.ID), nil).Want(404)
	guest.Put(path("/me/bookmarks/%s", open.ID), nil).Want(401)

	var preview models.ArticleDetail
	editor.Get(path("/admin/articles/%s/preview", draft.ID)).Want(200).Into(&preview)
	if !strings.Contains(preview.ContentHTML, "Secretword") {
		t.Error("preview has no body")
	}
}

func TestArticleLifecycle(t *testing.T) {
	env := testutil.New(t)
	editor := env.As("Editor", editorPerms...)

	var category, tag struct{ ID uuid.UUID }
	editor.Post(path("/admin/categories"), object{"name": "Backend"}).Want(201).Into(&category)
	editor.Post(path("/admin/categories"), object{"name": "backend"}).Want(409)
	editor.Post(path("/admin/tags"), object{"name": "Go"}).Want(201).Into(&tag)

	in := article("O‘zbekcha maqola", "public")
	in["category_id"], in["tag_ids"] = category.ID, []uuid.UUID{tag.ID}
	in["price"] = object{"amount": "99.90", "currency": "USD"}
	in["content_html"] = `<p onclick="x()">Hi</p><script>alert(1)</script>`
	var a, second models.AdminArticle
	editor.Post(path("/admin/articles"), in).Want(201).Into(&a)
	if a.Slug != "ozbekcha-maqola" || a.Status != "draft" || a.Price.Amount != "99.90" || a.Category.Slug != "backend" {
		t.Errorf("created %+v", a)
	}
	if strings.Contains(a.ContentHTML, "script") || strings.Contains(a.ContentHTML, "onclick") {
		t.Errorf("unsafe html stored: %s", a.ContentHTML)
	}
	editor.Post(path("/admin/articles"), in).Want(201).Into(&second)
	if second.Slug != "ozbekcha-maqola-2" {
		t.Errorf("second slug = %s", second.Slug)
	}
	editor.Delete(path("/admin/categories/%s", category.ID)).Want(409)

	in["version"], in["title"] = a.Version, "Changed"
	editor.Put(path("/admin/articles/%s", a.ID), in).Want(200).Into(&a)
	if a.Title != "Changed" || a.Slug != "ozbekcha-maqola" {
		t.Errorf("updated %+v", a)
	}
	if res := editor.Put(path("/admin/articles/%s", a.ID), in); res.Status != 409 {
		t.Errorf("stale version gave %d", res.Status)
	}

	empty := article("Empty", "public")
	empty["content_html"] = ""
	var e models.AdminArticle
	editor.Post(path("/admin/articles"), empty).Want(201).Into(&e)
	editor.Post(path("/admin/articles/%s/publish", e.ID), nil).Want(422)

	editor.Post(path("/admin/articles/%s/schedule", a.ID), object{"publish_at": time.Now().Add(-time.Hour)}).Want(422)
	editor.Post(path("/admin/articles/%s/schedule", a.ID), object{"publish_at": time.Now().Add(time.Hour)}).Want(200).Into(&a)
	if a.Status != "scheduled" {
		t.Errorf("status = %s", a.Status)
	}
	w := workers.Worker{Store: env.Store, Redis: env.Redis, Consumer: "test"}
	ctx := context.Background()
	if err := w.PublishDue(ctx); err != nil {
		t.Fatal(err)
	}
	env.Anonymous().Get(path("/articles/%s", a.Slug)).Want(404)
	if _, err := env.Pool.Exec(ctx, "UPDATE articles SET scheduled_at = now() - interval '1 second' WHERE id=$1", a.ID); err != nil {
		t.Fatal(err)
	}
	if err := w.PublishDue(ctx); err != nil {
		t.Fatal(err)
	}
	env.Anonymous().Get(path("/articles/%s", a.Slug)).Want(200)

	editor.Post(path("/admin/articles/%s/unpublish", a.ID), nil).Want(200)
	env.Anonymous().Get(path("/articles/%s", a.Slug)).Want(404)
	editor.Delete(path("/admin/articles/%s", a.ID)).Want(204)
	editor.Get(path("/admin/articles/%s", a.ID)).Want(404)

	var logs models.List[models.Activity]
	env.As("Auditor", models.PermLogs).Get(path("/admin/activity-logs?action=article.")).Want(200).Into(&logs)
	seen := map[string]bool{}
	for _, l := range logs.Items {
		seen[l.Action] = true
	}
	for _, action := range []string{"article.created", "article.updated", "article.scheduled", "article.published", "article.unpublished", "article.deleted"} {
		if !seen[action] {
			t.Errorf("%s was not logged", action)
		}
	}
}

func TestReaderState(t *testing.T) {
	env := testutil.New(t)
	editor := env.As("Editor", editorPerms...)
	a := publish(t, editor, article("One", "public"))
	one, two := env.As("One"), env.As("Two")

	one.Put(path("/me/bookmarks/%s", a.ID), nil).Want(204)
	one.Put(path("/me/bookmarks/%s", a.ID), nil).Want(204)
	var bookmarks models.List[models.ArticleCard]
	one.Get(path("/me/bookmarks")).Want(200).Into(&bookmarks)
	if bookmarks.Total != 1 || !bookmarks.Items[0].Bookmarked {
		t.Errorf("bookmarks = %+v", bookmarks)
	}
	two.Get(path("/me/bookmarks")).Want(200).Into(&bookmarks)
	if bookmarks.Total != 0 {
		t.Error("bookmarks are shared between users")
	}

	one.Put(path("/me/history/%s", a.ID), object{"progress": 60}).Want(204)
	one.Put(path("/me/history/%s", a.ID), object{"progress": 10}).Want(204)
	one.Put(path("/me/history/%s", a.ID), object{"progress": 101}).Want(422)
	var history models.List[models.HistoryItem]
	one.Get(path("/me/history")).Want(200).Into(&history)
	if len(history.Items) != 1 || history.Items[0].Progress != 60 {
		t.Errorf("history = %+v", history)
	}

	guest := env.Anonymous()
	guest.Post(path("/articles/%s/view", a.Slug), nil).Want(204)
	guest.Post(path("/articles/%s/view", a.Slug), nil).Want(204)
	one.Post(path("/articles/%s/view", a.Slug), nil).Want(204)
	var detail models.ArticleDetail
	guest.Get(path("/articles/%s", a.Slug)).Want(200).Into(&detail)
	if detail.ViewCount != 2 {
		t.Errorf("views = %d, want 2", detail.ViewCount)
	}
	one.Delete(path("/me/history")).Want(204)
	one.Delete(path("/me/bookmarks/%s", a.ID)).Want(204)
}

func TestMedia(t *testing.T) {
	env := testutil.New(t)
	editor := env.As("Editor", editorPerms...)
	upload := path("/admin/media")

	env.As("Reader").Form(upload, nil, testutil.File{Name: "a.png", Data: pngFile(t)}).Want(403)
	for name, data := range map[string][]byte{
		"evil.svg": []byte("<svg onload=alert(1)>"), "fake.png": []byte("<html>"), "doc.pdf": []byte("%PDF-1.7"),
	} {
		editor.Form(upload, nil, testutil.File{Name: name, Data: data}).Want(415)
	}
	editor.Form(upload, nil, testutil.File{Name: "big.png", Data: append(pngFile(t), make([]byte, 1<<20)...)}).Want(413)

	var m models.Media
	editor.Form(upload, nil, testutil.File{Name: "../../a.png", Data: pngFile(t)}).Want(201).Into(&m)
	if m.OriginalName != "a.png" || *m.Width != 8 {
		t.Errorf("media = %+v", m)
	}
	guest := env.Anonymous()
	res := guest.Get(m.URL).Want(200)
	if res.Header.Get("Content-Type") != "image/png" || res.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("headers = %v", res.Header)
	}
	guest.Get(m.Path).Want(403)
	guest.Get(strings.Replace(m.URL, "sig=", "sig=x", 1)).Want(403)

	in := article("With image", "public")
	in["cover_media_id"], in["content_html"] = m.ID, `<figure class="image"><img src="`+m.URL+`"></figure>`
	a := publish(t, editor, in)
	editor.Delete(path("/admin/media/%s", m.ID)).Want(409)
	var detail models.ArticleDetail
	guest.Get(path("/articles/%s", a.Slug)).Want(200).Into(&detail)
	src := regexp.MustCompile(`src="([^"]+)"`).FindStringSubmatch(detail.ContentHTML)
	if src == nil {
		t.Fatalf("no image in %s", detail.ContentHTML)
	}
	guest.Get(strings.ReplaceAll(src[1], "&amp;", "&")).Want(200)

	var stored string
	if err := env.Pool.QueryRow(context.Background(), "SELECT content_html FROM articles WHERE id=$1", a.ID).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(stored, "sig=") {
		t.Error("a signature was stored")
	}
	editor.Delete(path("/admin/articles/%s", a.ID)).Want(204)
	editor.Delete(path("/admin/media/%s", m.ID)).Want(204)
	guest.Get(m.URL).Want(404)
}

func newTicket() map[string]string {
	return map[string]string{"subject": "Help", "category": "go", "description": "It does not compile"}
}

func TestTicketFlow(t *testing.T) {
	env := testutil.New(t)
	ctx := context.Background()
	env.Redis.Del(ctx, workers.NotificationStream)
	user, other := env.As("Ali Karimov"), env.As("Other")
	staff := env.As("Support", supportPerms...)

	env.Anonymous().Form(path("/tickets"), newTicket()).Want(401)
	bad := newTicket()
	bad["category"] = "payments"
	user.Form(path("/tickets"), bad).Want(422)
	user.Form(path("/tickets"), newTicket(), testutil.File{Name: "x.exe", Data: []byte("MZ")}).Want(415)

	var ticket models.TicketDetail
	user.Form(path("/tickets"), newTicket(), testutil.File{Name: "log.txt", Data: []byte("panic")}).Want(201).Into(&ticket)
	if !regexp.MustCompile(`^T-\d{4}-\d{6}$`).MatchString(ticket.Number) || ticket.Status != "new" {
		t.Errorf("ticket = %+v", ticket)
	}
	file := path("/attachments/%s", ticket.Messages[0].Attachments[0].ID)
	res := user.Get(file).Want(200)
	if string(res.Body) != "panic" || !strings.HasPrefix(res.Header.Get("Content-Disposition"), "attachment") {
		t.Errorf("attachment: %q %v", res.Body, res.Header)
	}
	mine := path("/tickets/%s", ticket.ID)
	for _, p := range []string{mine, file} {
		other.Get(p).Want(404)
		env.Anonymous().Get(p).Want(401)
	}
	other.Form(mine+"/messages", map[string]string{"body": "x"}).Want(404)
	other.Post(mine+"/close", nil).Want(404)
	user.Get(path("/admin/tickets/%s", ticket.ID)).Want(403)

	admin := path("/admin/tickets/%s", ticket.ID)
	staff.Get(file).Want(200)
	var note models.AdminTicketDetail
	staff.Form(admin+"/messages", map[string]string{"body": "internal remark", "internal": "true"},
		testutil.File{Name: "note.txt", Data: []byte("n")}).Want(201).Into(&note)
	if note.Status != "new" || len(note.Messages) != 2 || note.User.Name != "Ali Karimov" {
		t.Errorf("note = %+v", note)
	}
	if res := user.Get(mine).Want(200); bytes.Contains(res.Body, []byte("internal remark")) || bytes.Contains(res.Body, []byte("assignee")) {
		t.Errorf("internal data reached the user: %s", res.Body)
	}
	user.Get(path("/attachments/%s", note.Messages[1].Attachments[0].ID)).Want(404)

	staff.Patch(admin, object{"assigned_to": other.User.ID}).Want(422)
	staff.Patch(admin, object{"assigned_to": staff.User.ID, "status": "in_review", "priority": "urgent"}).Want(200)
	staff.Form(admin+"/messages", map[string]string{"body": "Try go mod tidy"}).Want(201)
	user.Get(mine).Want(200).Into(&ticket)
	if ticket.Status != "answered" || ticket.Messages[len(ticket.Messages)-1].AuthorName != "Support" {
		t.Errorf("after the answer: %+v", ticket)
	}
	user.Form(mine+"/messages", map[string]string{"body": "Still broken"}).Want(201).Into(&ticket)
	if ticket.Status != "in_progress" {
		t.Errorf("status = %s", ticket.Status)
	}
	user.Post(mine+"/close", nil).Want(200)
	user.Form(mine+"/messages", map[string]string{"body": "x"}).Want(409)
	staff.Patch(admin, object{"status": "in_progress"}).Want(200)
	user.Form(mine+"/messages", map[string]string{"body": "again"}).Want(201)

	for query, want := range map[string]int64{
		"q=" + ticket.Number: 1, "q=karimov": 1, "q=nobody": 0, "status=open": 1, "status=closed": 0, "assignee=me": 1,
		"assignee=none": 0, "category=go&priority=urgent": 1, "user_id=" + user.User.ID.String(): 1,
	} {
		var list models.List[models.AdminTicket]
		staff.Get(path("/admin/tickets?%s", query)).Want(200).Into(&list)
		if list.Total != want {
			t.Errorf("%s found %d, want %d", query, list.Total, want)
		}
	}

	w := workers.Worker{Store: env.Store, Redis: env.Redis, Consumer: "test"}
	if err := w.RelayNotifications(ctx); err != nil {
		t.Fatal(err)
	}
	messages, err := env.Redis.XRange(ctx, workers.NotificationStream, "-", "+").Result()
	if err != nil {
		t.Fatal(err)
	}
	var kinds []string
	for _, m := range messages {
		var n models.Notification
		if err := json.Unmarshal([]byte(m.Values["data"].(string)), &n); err != nil {
			t.Fatal(err)
		}
		kinds = append(kinds, n.Type+">"+n.Recipient.Kind)
	}
	want := []string{
		"ticket.created>admin", "ticket.status_changed>user", "ticket.answered>user", "ticket.user_message>user",
		"ticket.status_changed>user", "ticket.user_message>user",
	}
	if !slices.Equal(kinds, want) {
		t.Errorf("notifications\n got %v\nwant %v", kinds, want)
	}
	if err := w.RelayNotifications(ctx); err != nil {
		t.Fatal(err)
	}
	if n := env.Redis.XLen(ctx, workers.NotificationStream).Val(); n != int64(len(want)) {
		t.Errorf("relayed twice: %d", n)
	}
}

func TestTicketRateLimit(t *testing.T) {
	env := testutil.New(t)
	user := env.As("Spammer")
	for range 5 {
		user.Form(path("/tickets"), newTicket()).Want(201)
	}
	if res := user.Form(path("/tickets"), newTicket()).Want(429); res.Header.Get("Retry-After") == "" {
		t.Error("no Retry-After")
	}
}

func TestTokens(t *testing.T) {
	env := testutil.New(t)
	ctx := context.Background()
	c := env.As("User")
	me := path("/me/bookmarks")
	c.Get(me).Want(200)

	try := func(name string, want string, change func(jwt.MapClaims)) {
		t.Helper()
		other := *c
		other.Token = testutil.Token(c.User, change)
		if res := other.Get(me).Want(401); res.Code() != want {
			t.Errorf("%s: code = %s, want %s", name, res.Code(), want)
		}
	}
	try("expired", "token_expired", func(m jwt.MapClaims) { m["exp"] = time.Now().Add(-time.Minute).Unix() })
	try("audience", "unauthenticated", func(m jwt.MapClaims) { m["aud"] = "other" })
	try("issuer", "unauthenticated", func(m jwt.MapClaims) { m["iss"] = "other" })
	try("no expiry", "unauthenticated", func(m jwt.MapClaims) { delete(m, "exp") })
	try("no session", "unauthenticated", func(m jwt.MapClaims) { delete(m, "sid") })

	forged := *c
	forged.Token = c.Token[:len(c.Token)-4] + "AAAA"
	forged.Get(me).Want(401)
	unsigned, _ := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.MapClaims{"sub": c.User.ID.String()}).SignedString(jwt.UnsafeAllowNoneSignatureType)
	forged.Token = unsigned
	forged.Get(me).Want(401)
	// A bad token is reported on public pages too, so that the client refreshes it.
	forged.Get(path("/articles")).Want(401)

	session := uuid.NewString()
	other := *c
	other.Token = testutil.Token(c.User, func(m jwt.MapClaims) { m["sid"] = session })
	other.Get(me).Want(200)
	env.Redis.Set(ctx, "auth:revoked:sid:"+session, "1", time.Minute)
	if res := other.Get(me).Want(401); res.Code() != "token_revoked" {
		t.Errorf("code = %s", res.Code())
	}
	c.Get(me).Want(200)
	env.Redis.Set(ctx, "auth:revoked:user:"+c.User.ID.String(), time.Now().UnixMilli()+1, time.Minute)
	c.Get(me).Want(401)
	c.Token = testutil.Token(c.User, func(m jwt.MapClaims) { m["iat_ms"] = time.Now().UnixMilli() + 10 })
	c.Get(me).Want(200)
}

// Every admin route must refuse guests, ordinary users and staff without the
// right permission. New routes are covered automatically.
func TestAdminRoutesAreGuarded(t *testing.T) {
	env := testutil.New(t)
	user, unrelated := env.As("User"), env.As("Staff", "something.else")
	guest := env.Anonymous()
	checked := 0
	for i, r := range env.Handler.(*gin.Engine).Routes() {
		if !strings.HasPrefix(r.Path, "/api/v1/admin/") {
			continue
		}
		checked++
		guest.IP = "192.0.2." + string(rune('1'+i%9))
		p := strings.ReplaceAll(r.Path, ":id", uuid.NewString())
		for _, c := range []*testutil.Client{user, unrelated} {
			if res := c.Do(r.Method, p, nil); res.Status != 403 {
				t.Errorf("%s %s answered %d to %s", r.Method, r.Path, res.Status, c.User.DisplayName)
			}
		}
		if res := guest.Do(r.Method, p, nil); res.Status != 401 {
			t.Errorf("%s %s answered %d to a guest", r.Method, r.Path, res.Status)
		}
	}
	if checked < 30 {
		t.Errorf("only %d admin routes found", checked)
	}
}

func TestContentAndSettings(t *testing.T) {
	env := testutil.New(t)
	editor, guest := env.As("Editor", editorPerms...), env.Anonymous()
	profile := object{
		"full_name": "Ahrorjon", "headline": "Backend engineer", "bio_html": "<p>Hi</p><script>x</script>", "email": "a@example.com",
		"experiences": []object{{"company": "ACME", "title": "Dev", "started_on": "2020-01-01", "ended_on": nil}},
		"education":   []object{{"institution": "TUIT", "start_year": 2016, "end_year": 2020}},
		"skills":      []object{{"name": "Go", "kind": "language", "level": 5}},
		"projects":    []object{{"title": "Platform", "url": "https://example.com", "technologies": []string{"Go"}, "featured": true}},
	}
	var saved, again models.Profile
	editor.Put(path("/admin/profile"), profile).Want(200).Into(&saved)
	if saved.BioHTML != "<p>Hi</p>" || len(saved.Experiences) != 1 || saved.Projects[0].Title != "Platform" {
		t.Errorf("saved = %+v", saved)
	}
	editor.Put(path("/admin/profile"), saved).Want(200).Into(&again)
	if again.Projects[0].ID != saved.Projects[0].ID {
		t.Error("project ids changed on save")
	}
	profile["projects"] = []object{{"title": "x", "url": "javascript:alert(1)"}}
	res := editor.Put(path("/admin/profile"), profile).Want(422)
	if !bytes.Contains(res.Body, []byte("projects[0].url")) {
		t.Errorf("fields = %s", res.Body)
	}

	links := object{"items": []object{{"title": "GitHub", "url": "https://github.com/x", "kind": "github"}}}
	editor.Put(path("/admin/links"), links).Want(200)
	guest.Get(path("/links")).Want(200)
	publish(t, editor, article("Hello", "public"))
	var home models.Home
	guest.Get(path("/home")).Want(200).Into(&home)
	if home.Profile.FullName != "Ahrorjon" || len(home.Latest) != 1 || len(home.Updates) != 3 || len(home.Projects) != 1 {
		t.Errorf("home = %+v", home)
	}

	owner := env.As("Owner", models.PermSettings)
	settings := models.DefaultSettings()
	settings.WatermarkTemplate = "for {name}"
	owner.Put(path("/admin/settings"), settings).Want(200)
	var detail models.ArticleDetail
	env.As("Bek").Get(path("/articles/hello")).Want(200).Into(&detail)
	if detail.Protection.Watermark.Text != "for Bek" {
		t.Errorf("watermark = %+v", detail.Protection.Watermark)
	}
	settings.WatermarkOpacity = 5
	owner.Put(path("/admin/settings"), settings).Want(422)
}

func TestDashboardAndHealth(t *testing.T) {
	env := testutil.New(t)
	ctx := context.Background()
	admin := env.As("Admin", models.PermDashboard, models.PermLogs, models.PermSystem, models.PermUsersView)
	env.As("User").Form(path("/tickets"), newTicket()).Want(201)

	var d models.Dashboard
	admin.Get(path("/admin/dashboard?days=7")).Want(200).Into(&d)
	if d.Users == nil || d.Users.Total != 2 || d.Tickets.New != 1 || len(d.ViewsPerDay) != 7 || d.TicketsPerDay[6].Count != 1 {
		t.Errorf("dashboard = %+v", d)
	}
	admin.Get(path("/admin/dashboard?days=5")).Want(422)
	env.Identity.SetDown(true)
	d = models.Dashboard{}
	admin.Get(path("/admin/dashboard")).Want(200).Into(&d)
	if d.Users != nil {
		t.Error("user numbers must be missing, not zero, when identity is down")
	}

	env.Redis.Del(ctx, "health:platform-worker", "health:identity-worker")
	status := func() map[string]string {
		var h models.SystemHealth
		admin.Get(path("/admin/system/health")).Want(200).Into(&h)
		if h.DatabaseSizeBytes == 0 || h.Memory.TotalBytes == 0 || h.Disk.TotalBytes == 0 {
			t.Errorf("resources are missing: %+v", h)
		}
		out := map[string]string{}
		for _, s := range h.Services {
			out[s.Name] = s.Status
		}
		return out
	}
	before := status()
	for name, want := range map[string]string{
		"postgresql": "ok", "redis": "ok", "media_storage": "ok", "identity_api": "error", "platform_worker": "error", "backup": "error",
	} {
		if before[name] != want {
			t.Errorf("%s = %s, want %s", name, before[name], want)
		}
	}
	env.Identity.SetDown(false)
	if err := (&workers.Worker{Store: env.Store, Redis: env.Redis}).Heartbeat(ctx); err != nil {
		t.Fatal(err)
	}
	backup := object{"state": "ok", "last_success_at": time.Now(), "next_run_at": time.Now().Add(time.Hour)}
	data, _ := json.Marshal(backup)
	if err := os.WriteFile(env.Config.BackupStatusPath, data, 0o600); err != nil {
		t.Fatal(err)
	}
	after := status()
	for _, name := range []string{"identity_api", "platform_worker", "backup"} {
		if after[name] != "ok" {
			t.Errorf("%s = %s", name, after[name])
		}
	}
	guest := env.Anonymous()
	if res := guest.Get("/readyz").Want(200); string(res.Body) != `{"status":"ok"}` {
		t.Errorf("readyz reveals %s", res.Body)
	}
	guest.Get("/nope").Want(404)
	guest.Post("/api/v1/home", nil).Want(405)
}

func TestIngestEvents(t *testing.T) {
	env := testutil.New(t)
	ctx := context.Background()
	env.Redis.Del(ctx, workers.EventStream)
	audit, system := uuid.NewString(), uuid.NewString()
	for _, data := range []string{
		`{"id":"` + audit + `","kind":"audit","occurred_at":"2026-01-02T03:04:05Z","actor_name":"Admin","action":"user.blocked","ip":"","metadata":{}}`,
		`{"id":"` + audit + `","kind":"audit","occurred_at":"2026-01-02T03:04:05Z","actor_name":"Admin","action":"user.blocked","ip":"","metadata":{}}`,
		`not json`,
		`{"id":"` + system + `","kind":"system","level":"error","source":"bot","message":"boom"}`,
	} {
		env.Redis.XAdd(ctx, &redis.XAddArgs{Stream: workers.EventStream, Values: object{"data": data}})
	}
	w := workers.Worker{Store: env.Store, Redis: env.Redis, Consumer: "test"}
	if err := w.IngestEvents(ctx); err != nil {
		t.Fatal(err)
	}
	logs, total, err := env.Store.Activity.List(ctx, models.ActivityFilter{})
	if err != nil || total != 1 || logs[0].Action != "user.blocked" || logs[0].CreatedAt.Year() != 2026 {
		t.Errorf("logs = %+v, %v", logs, err)
	}
	if _, total, _ := env.Store.Activity.Events(ctx, models.SystemEventFilter{Level: "error"}); total != 1 {
		t.Errorf("system events = %d", total)
	}
	if pending := env.Redis.XPending(ctx, workers.EventStream, "platform-worker").Val(); pending.Count != 0 {
		t.Errorf("%d events were not acknowledged", pending.Count)
	}
}

func TestErrorsUseTheEnvelope(t *testing.T) {
	env := testutil.New(t)
	editor := env.As("Editor", editorPerms...)
	res := editor.Post(path("/admin/articles"), object{"title": "", "visibility": "all"}).Want(http.StatusUnprocessableEntity)
	var body struct {
		Error struct {
			Code      string
			Fields    map[string]string
			RequestID string `json:"request_id"`
		}
	}
	res.Into(&body)
	if body.Error.Code != "validation_error" || body.Error.Fields["title"] == "" || body.Error.Fields["visibility"] == "" || body.Error.RequestID == "" {
		t.Errorf("body = %s", res.Body)
	}
	editor.Get(path("/articles?page_size=1000")).Want(422)
	editor.Get(path("/admin/articles/not-a-uuid")).Want(404)
}
