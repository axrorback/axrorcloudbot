package sniff

import (
	"bytes"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
)

func encoded(t *testing.T, enc func(*bytes.Buffer, image.Image) error) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := enc(&buf, image.NewRGBA(image.Rect(0, 0, 4, 3))); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func pngData(t *testing.T) []byte {
	return encoded(t, func(b *bytes.Buffer, i image.Image) error { return png.Encode(b, i) })
}

func jpegData(t *testing.T) []byte {
	return encoded(t, func(b *bytes.Buffer, i image.Image) error { return jpeg.Encode(b, i, nil) })
}

func TestDetect(t *testing.T) {
	info, ok := Detect("Photo.PNG", pngData(t))
	if !ok || info.MIME != "image/png" || info.Width != 4 || info.Height != 3 {
		t.Fatalf("got %+v %v", info, ok)
	}
	refused := map[string][]byte{
		"page.html":   []byte("<html></html>"),
		"a.svg":       []byte("<svg></svg>"),
		"run.exe":     []byte("MZ"),
		"fake.png":    []byte("<html><script>"),
		"jpeg.png":    jpegData(t),
		"broken.png":  pngData(t)[:20],
		"fake.pdf":    []byte("hello"),
		"binary.txt":  {0, 1, 2},
		"noextension": []byte("x"),
		"empty.txt":   {},
	}
	for name, data := range refused {
		if info, ok := Detect(name, data); ok {
			t.Errorf("%s accepted as %+v", name, info)
		}
	}
	for name, data := range map[string][]byte{"a.pdf": []byte("%PDF-1.7\n"), "a.log": []byte("salom"), "a.zip": []byte("PK\x03\x04")} {
		if _, ok := Detect(name, data); !ok {
			t.Errorf("%s refused", name)
		}
	}
}

func TestStripJPEGMetadata(t *testing.T) {
	clean := jpegData(t)
	exif := orientationSegment(6)
	comment := []byte{0xFF, 0xFE, 0, 8, 's', 'e', 'c', 'r', 'e', 't'}
	dirty := append([]byte{0xFF, 0xD8}, exif...)
	dirty = append(append(dirty, comment...), clean[2:]...)

	got := StripJPEGMetadata(dirty)
	if bytes.Contains(got, []byte("secret")) {
		t.Error("comment was kept")
	}
	if !bytes.Contains(got, exif) {
		t.Error("orientation was lost")
	}
	if _, err := jpeg.Decode(bytes.NewReader(got)); err != nil {
		t.Errorf("result does not decode: %v", err)
	}
	if !bytes.Equal(StripJPEGMetadata(clean), clean) {
		t.Error("clean file changed")
	}
	for n := range dirty { // truncated input must never panic
		StripJPEGMetadata(dirty[:n])
	}
}
