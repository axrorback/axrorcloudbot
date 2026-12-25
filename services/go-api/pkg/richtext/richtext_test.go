package richtext

import (
	"strings"
	"testing"
)

const id = "0190a0b0-0000-7000-8000-000000000001"

func process(t *testing.T, in string) Document {
	t.Helper()
	doc, err := Process(in)
	if err != nil {
		t.Fatal(err)
	}
	return doc
}

func TestProcessRemovesActiveContent(t *testing.T) {
	for _, in := range []string{
		`<script>alert(1)</script>`,
		`<p onclick="alert(1)">x</p>`,
		`<a href="javascript:alert(1)">x</a>`,
		`<img src="x" onerror="alert(1)">`,
		`<iframe src="https://evil.example"></iframe>`,
		`<svg><script>alert(1)</script></svg>`,
		`<p style="background:url(javascript:alert(1))">x</p>`,
		`<span style="color:expression(alert(1))">x</span>`,
		`<figure class="media"><oembed url="javascript:alert(1)"></oembed></figure>`,
		`<form action="/x"><input></form>`,
		`<style>*{display:none}</style>`,
	} {
		out := strings.ToLower(process(t, in).HTML)
		for _, bad := range []string{"script", "alert", "onerror", "onclick", "iframe", "<form", "<style"} {
			if strings.Contains(out, bad) {
				t.Errorf("%q kept %q: %s", in, bad, out)
			}
		}
	}
}

func TestProcessKeepsEditorOutput(t *testing.T) {
	for _, in := range []string{
		`<p style="text-align: center">x</p>`,
		`<pre><code class="language-python">print(1)</code></pre>`,
		`<figure class="table"><table><tbody><tr><td colspan="2">x</td></tr></tbody></table></figure>`,
		`<figure class="media"><oembed url="https://www.youtube.com/watch?v=abc"></oembed></figure>`,
		`<blockquote><p>q</p></blockquote>`,
		`<p><u>u</u> <mark class="marker-yellow">m</mark></p>`,
		`<ol start="3"><li>x</li></ol>`,
	} {
		if out := process(t, in).HTML; out != in {
			t.Errorf("changed\n in: %s\nout: %s", in, out)
		}
	}
}

func TestProcessImages(t *testing.T) {
	doc := process(t, `<figure class="image"><img src="https://app.example`+MediaPath+id+`?exp=1&sig=x" alt="a"></figure>`+
		`<p><img src="https://tracker.example/pixel.png">text</p>`)
	if !strings.Contains(doc.HTML, `src="`+MediaPath+id+`"`) || strings.Contains(doc.HTML, "sig=") {
		t.Errorf("signature must not be stored: %s", doc.HTML)
	}
	if strings.Contains(doc.HTML, "tracker") {
		t.Errorf("foreign image kept: %s", doc.HTML)
	}
	if len(doc.MediaIDs) != 1 || doc.MediaIDs[0] != id {
		t.Errorf("media ids = %v", doc.MediaIDs)
	}
	signed := SignMedia(doc.HTML, func(id string) string { return MediaPath + id + "?exp=1&sig=y" })
	if !strings.Contains(signed, `?exp=1&amp;sig=y"`) {
		t.Errorf("not signed: %s", signed)
	}
}

func TestProcessHeadingsAndText(t *testing.T) {
	doc := process(t, `<h2>Kirish</h2><p>Hello <b>wor</b>ld</p><h3>Kirish</h3><h2>O‘zbek tili</h2>`)
	got := []string{}
	for _, h := range doc.Headings {
		got = append(got, h.ID)
	}
	if strings.Join(got, ",") != "h-kirish,h-kirish-2,h-ozbek-tili" {
		t.Errorf("ids = %v", got)
	}
	if doc.Text != "Kirish Hello world Kirish O‘zbek tili" {
		t.Errorf("text = %q", doc.Text)
	}
	if again := process(t, doc.HTML); again.HTML != doc.HTML {
		t.Errorf("not idempotent:\n%s\n%s", doc.HTML, again.HTML)
	}
}

func TestReadingMinutes(t *testing.T) {
	if m := process(t, "<p>"+strings.Repeat("word ", 1000)+"</p>").ReadingMinutes; m != 5 {
		t.Errorf("minutes = %d", m)
	}
	if m := process(t, "").ReadingMinutes; m != 1 {
		t.Errorf("minutes = %d", m)
	}
}

func TestSlug(t *testing.T) {
	for in, want := range map[string]string{
		"Django & Go: 2 services!": "django-go-2-services",
		"O‘zbekcha sarlavha":       "ozbekcha-sarlavha",
		"Қўлланма":                 "qollanma",
		"—":                        "",
	} {
		if got := Slug(in); got != want {
			t.Errorf("Slug(%q) = %q, want %q", in, got, want)
		}
	}
}
