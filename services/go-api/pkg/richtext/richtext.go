// Package richtext turns editor HTML into safe, normalized article HTML.
package richtext

import (
	"fmt"
	"regexp"
	"strings"
	"unicode"

	"github.com/microcosm-cc/bluemonday"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// MediaPath is the stored form of an uploaded file's address.
const MediaPath = "/api/v1/media/"

const wordsPerMinute = 200

type Heading struct {
	ID    string `json:"id"`
	Text  string `json:"text"`
	Level int    `json:"level"`
}

type Document struct {
	HTML           string
	Text           string
	Headings       []Heading
	MediaIDs       []string
	ReadingMinutes int
}

const uuidPattern = `[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`

var (
	mediaSource = regexp.MustCompile(`^(?:https?://[^/]+)?` + MediaPath + `(` + uuidPattern + `)(?:\?.*)?$`)
	storedMedia = regexp.MustCompile(`(src|poster)="` + MediaPath + `(` + uuidPattern + `)"`)
	policy      = newPolicy()
)

func newPolicy() *bluemonday.Policy {
	p := bluemonday.NewPolicy()
	p.AllowStandardURLs()
	p.AllowElements("p", "br", "hr", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "u", "s", "sub", "sup",
		"blockquote", "ul", "ol", "li", "pre", "code", "span", "mark", "figure", "figcaption",
		"table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col", "a", "img")
	p.AllowNoAttrs().OnElements("span", "a", "col")

	p.AllowAttrs("href").OnElements("a")
	p.RequireNoReferrerOnLinks(true)
	p.AddTargetBlankToFullyQualifiedLinks(true)

	p.AllowAttrs("src").Matching(regexp.MustCompile(`^(?:https?://[^/]+)?`+MediaPath)).
		OnElements("img", "video", "audio")
	p.AllowAttrs("alt").OnElements("img")
	p.AllowAttrs("width", "height").Matching(bluemonday.Integer).OnElements("img", "video")
	p.AllowAttrs("controls").Matching(regexp.MustCompile(`^(controls|true)?$`)).OnElements("video", "audio")

	// Only the class names that the editor itself produces.
	p.AllowAttrs("class").Matching(regexp.MustCompile(`^language-[a-z0-9+#-]{1,30}$`)).OnElements("code")
	p.AllowAttrs("class").Matching(regexp.MustCompile(
		`^(image|table|media|image_resized|image-style-[a-z-]+|table-style-[a-z-]+|\s)+$`)).OnElements("figure")
	p.AllowAttrs("class").Matching(regexp.MustCompile(`^(marker|pen)-(yellow|green|pink|blue|red)$`)).OnElements("mark")
	p.AllowAttrs("class").Matching(regexp.MustCompile(`^callout(-(info|warning|tip))?$`)).OnElements("p")

	p.AllowAttrs("colspan", "rowspan", "span").Matching(bluemonday.Integer).OnElements("td", "th", "col", "colgroup")
	p.AllowAttrs("scope").Matching(regexp.MustCompile(`^(row|col)$`)).OnElements("th")
	p.AllowAttrs("start").Matching(bluemonday.Integer).OnElements("ol")
	p.AllowAttrs("reversed").Matching(regexp.MustCompile(`^(reversed)?$`)).OnElements("ol")
	p.AllowAttrs("url").Matching(regexp.MustCompile(`^https://`)).OnElements("oembed")

	size := regexp.MustCompile(`^\d{1,4}(\.\d{1,4})?(px|em|rem|%)$`)
	color := regexp.MustCompile(`^(#[0-9a-fA-F]{3,8}|(rgb|hsl)a?\([0-9.,%\s/]+\)|[a-z]{3,20})$`)
	p.AllowStyles("text-align").Matching(regexp.MustCompile(`^(left|right|center|justify)$`)).
		OnElements("p", "h2", "h3", "h4", "h5", "h6", "td", "th", "li", "figcaption")
	p.AllowStyles("margin-left").Matching(size).OnElements("p", "h2", "h3", "h4", "li")
	p.AllowStyles("color", "background-color").Matching(color).OnElements("span", "td", "th")
	p.AllowStyles("font-size").Matching(size).OnElements("span")
	p.AllowStyles("font-family").Matching(regexp.MustCompile(`^[A-Za-z0-9 ,'"-]{1,100}$`)).OnElements("span")
	p.AllowStyles("width").Matching(size).OnElements("figure", "img", "table", "col", "td", "th")
	p.AllowStyles("aspect-ratio").Matching(regexp.MustCompile(`^\d{1,5}\s*/\s*\d{1,5}$`)).OnElements("img")
	p.AllowStyles("list-style-type").Matching(regexp.MustCompile(`^[a-z-]{3,30}$`)).OnElements("ul", "ol")
	return p
}

// Process sanitizes editor HTML, gives headings stable ids and extracts the data
// that is stored next to it. Images that are not uploads of this platform are removed.
func Process(input string) (Document, error) {
	root := &html.Node{Type: html.ElementNode, DataAtom: atom.Div, Data: "div"}
	nodes, err := html.ParseFragment(strings.NewReader(policy.Sanitize(input)), root)
	if err != nil {
		return Document{}, fmt.Errorf("parse html: %w", err)
	}
	b := builder{ids: map[string]int{}, media: map[string]bool{}}
	for _, n := range nodes {
		root.AppendChild(n)
	}
	b.walk(root)

	var out strings.Builder
	for n := root.FirstChild; n != nil; n = n.NextSibling {
		if err := html.Render(&out, n); err != nil {
			return Document{}, fmt.Errorf("render html: %w", err)
		}
	}
	text := strings.Join(strings.Fields(b.text.String()), " ")
	return Document{
		HTML: strings.TrimSpace(out.String()), Text: text, Headings: b.headings, MediaIDs: b.mediaIDs,
		ReadingMinutes: max(1, (len(strings.Fields(text))+wordsPerMinute/2)/wordsPerMinute),
	}, nil
}

// SignMedia appends a query, produced by sign, to every stored media address.
func SignMedia(content string, sign func(id string) string) string {
	return storedMedia.ReplaceAllStringFunc(content, func(match string) string {
		parts := storedMedia.FindStringSubmatch(match)
		return fmt.Sprintf(`%s="%s"`, parts[1], html.EscapeString(sign(parts[2])))
	})
}

type builder struct {
	text     strings.Builder
	headings []Heading
	ids      map[string]int
	media    map[string]bool
	mediaIDs []string
}

func (b *builder) walk(n *html.Node) {
	if n.Type == html.TextNode {
		b.text.WriteString(n.Data)
		return
	}
	for child := n.FirstChild; child != nil; {
		next := child.NextSibling
		if child.Type == html.ElementNode && !b.element(child) {
			n.RemoveChild(child)
		} else {
			b.walk(child)
			if child.Type == html.ElementNode && !inline[child.DataAtom] {
				b.text.WriteByte(' ')
			}
		}
		child = next
	}
}

var inline = map[atom.Atom]bool{
	atom.Strong: true, atom.B: true, atom.Em: true, atom.I: true, atom.U: true, atom.S: true, atom.Sub: true,
	atom.Sup: true, atom.Span: true, atom.Mark: true, atom.A: true, atom.Code: true,
}

func (b *builder) element(n *html.Node) bool {
	switch n.DataAtom {
	case atom.Img, atom.Video, atom.Audio:
		for i, a := range n.Attr {
			if a.Key != "src" {
				continue
			}
			match := mediaSource.FindStringSubmatch(a.Val)
			if match == nil {
				return false
			}
			n.Attr[i].Val = MediaPath + match[1]
			if !b.media[match[1]] {
				b.media[match[1]] = true
				b.mediaIDs = append(b.mediaIDs, match[1])
			}
			if n.DataAtom == atom.Img {
				n.Attr = append(n.Attr, html.Attribute{Key: "loading", Val: "lazy"})
			}
			return true
		}
		return false
	case atom.H2, atom.H3, atom.H4:
		title := strings.Join(strings.Fields(textOf(n)), " ")
		if title == "" {
			return true
		}
		id := b.uniqueID(Slug(title))
		n.Attr = append(n.Attr, html.Attribute{Key: "id", Val: id})
		b.headings = append(b.headings, Heading{ID: id, Text: title, Level: int(n.Data[1] - '0')})
	}
	return true
}

func (b *builder) uniqueID(slug string) string {
	if slug == "" {
		slug = "section"
	}
	// The prefix keeps heading ids from clashing with ids or globals of the page.
	id := "h-" + slug
	b.ids[id]++
	if n := b.ids[id]; n > 1 {
		return fmt.Sprintf("%s-%d", id, n)
	}
	return id
}

func textOf(n *html.Node) string {
	if n.Type == html.TextNode {
		return n.Data
	}
	var out strings.Builder
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		out.WriteString(textOf(child))
	}
	return out.String()
}

var transliteration = map[rune]string{
	'а': "a", 'б': "b", 'в': "v", 'г': "g", 'д': "d", 'е': "e", 'ё': "yo", 'ж': "j", 'з': "z", 'и': "i", 'й': "y",
	'к': "k", 'л': "l", 'м': "m", 'н': "n", 'о': "o", 'п': "p", 'р': "r", 'с': "s", 'т': "t", 'у': "u", 'ф': "f",
	'х': "x", 'ц': "ts", 'ч': "ch", 'ш': "sh", 'щ': "sh", 'ъ': "", 'ы': "i", 'ь': "", 'э': "e", 'ю': "yu", 'я': "ya",
	'ў': "o", 'қ': "q", 'ғ': "g", 'ҳ': "h",
}

// Slug makes a URL-safe name of at most 80 characters. Uzbek apostrophes
// disappear (o‘zbek → ozbek) and Cyrillic is transliterated.
func Slug(text string) string {
	var out strings.Builder
	dash := false
	for _, r := range strings.ToLower(text) {
		piece := ""
		switch {
		case r < unicode.MaxASCII && (unicode.IsLetter(r) || unicode.IsDigit(r)):
			piece = string(r)
		case strings.ContainsRune("'’‘ʻʼ`", r):
			continue
		default:
			var ok bool
			if piece, ok = transliteration[r]; !ok {
				dash = true
				continue
			}
		}
		if dash && out.Len() > 0 {
			out.WriteByte('-')
		}
		dash = false
		out.WriteString(piece)
		if out.Len() >= 80 {
			break
		}
	}
	return strings.Trim(out.String()[:min(out.Len(), 80)], "-")
}
