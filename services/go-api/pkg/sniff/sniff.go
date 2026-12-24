// Package sniff decides what an uploaded file really is. The declared content
// type is ignored: type comes from the content and must agree with the extension.
package sniff

import (
	"bytes"
	"encoding/binary"
	"image"
	_ "image/gif"  // register decoder
	_ "image/jpeg" // register decoder
	_ "image/png"  // register decoder
	"net/http"
	"path/filepath"
	"strings"
	"unicode/utf8"

	_ "golang.org/x/image/webp" // register decoder
)

const maxPixels = 50_000_000 // refuse decompression bombs

type Info struct {
	Kind   string // image, video, audio, document
	MIME   string
	Ext    string
	Width  int
	Height int
}

type format struct {
	kind string
	mime string
	ext  string
}

var byExtension = map[string]format{
	".jpg":  {"image", "image/jpeg", ".jpg"},
	".jpeg": {"image", "image/jpeg", ".jpg"},
	".png":  {"image", "image/png", ".png"},
	".gif":  {"image", "image/gif", ".gif"},
	".webp": {"image", "image/webp", ".webp"},
	".mp4":  {"video", "video/mp4", ".mp4"},
	".webm": {"video", "video/webm", ".webm"},
	".mp3":  {"audio", "audio/mpeg", ".mp3"},
	".pdf":  {"document", "application/pdf", ".pdf"},
	".zip":  {"document", "application/zip", ".zip"},
	".txt":  {"document", "text/plain; charset=utf-8", ".txt"},
	".log":  {"document", "text/plain; charset=utf-8", ".log"},
	".md":   {"document", "text/plain; charset=utf-8", ".md"},
	".json": {"document", "text/plain; charset=utf-8", ".json"},
}

// Detect returns false when the type is unknown, disguised or damaged.
func Detect(name string, data []byte) (Info, bool) {
	f, known := byExtension[strings.ToLower(filepath.Ext(name))]
	if !known || len(data) == 0 {
		return Info{}, false
	}
	info := Info{Kind: f.kind, MIME: f.mime, Ext: f.ext}
	if strings.HasPrefix(f.mime, "text/plain") {
		return info, utf8.Valid(data) && !bytes.ContainsRune(data, 0)
	}
	if f.mime == "audio/mpeg" {
		frame := len(data) > 1 && data[0] == 0xFF && data[1]&0xE0 == 0xE0
		return info, bytes.HasPrefix(data, []byte("ID3")) || frame
	}
	if http.DetectContentType(data) != f.mime {
		return Info{}, false
	}
	if f.kind == "image" {
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > maxPixels/cfg.Height {
			return Info{}, false
		}
		info.Width, info.Height = cfg.Width, cfg.Height
	}
	return info, true
}

// StripJPEGMetadata removes EXIF, XMP and comments (camera, GPS position) from a
// JPEG without re-encoding. Only the orientation is kept, otherwise phone photos
// would appear rotated. Data that is not a well-formed JPEG is returned unchanged.
func StripJPEGMetadata(data []byte) []byte {
	if len(data) < 4 || data[0] != 0xFF || data[1] != 0xD8 {
		return data
	}
	out := append(make([]byte, 0, len(data)), 0xFF, 0xD8)
	orientation := uint16(1)
	body := make([]byte, 0, len(data))
	for pos := 2; ; {
		if pos+4 > len(data) || data[pos] != 0xFF {
			return data
		}
		marker := data[pos+1]
		if marker == 0xDA { // image data starts, nothing after it is metadata
			body = append(body, data[pos:]...)
			break
		}
		size := int(binary.BigEndian.Uint16(data[pos+2:]))
		end := pos + 2 + size
		if size < 2 || end > len(data) {
			return data
		}
		segment := data[pos:end]
		switch marker {
		case 0xE1:
			if o := exifOrientation(segment[4:]); o != 0 {
				orientation = o
			}
		case 0xED, 0xFE: // Photoshop resources, comment
		default:
			body = append(body, segment...)
		}
		pos = end
	}
	if orientation > 1 && orientation <= 8 {
		out = append(out, orientationSegment(orientation)...)
	}
	return append(out, body...)
}

func exifOrientation(payload []byte) uint16 {
	if !bytes.HasPrefix(payload, []byte("Exif\x00\x00")) {
		return 0
	}
	tiff := payload[6:]
	if len(tiff) < 8 {
		return 0
	}
	var order binary.ByteOrder = binary.BigEndian
	if tiff[0] == 'I' {
		order = binary.LittleEndian
	}
	offset := uint64(order.Uint32(tiff[4:]))
	if offset+2 > uint64(len(tiff)) {
		return 0
	}
	count := uint64(order.Uint16(tiff[offset:]))
	for i := uint64(0); i < count; i++ {
		entry := offset + 2 + i*12
		if entry+12 > uint64(len(tiff)) {
			return 0
		}
		if order.Uint16(tiff[entry:]) == 0x0112 {
			return order.Uint16(tiff[entry+8:])
		}
	}
	return 0
}

func orientationSegment(value uint16) []byte {
	payload := []byte("Exif\x00\x00MM\x00\x2a\x00\x00\x00\x08\x00\x01" +
		"\x01\x12\x00\x03\x00\x00\x00\x01\x00\x00\x00\x00\x00\x00\x00\x00")
	binary.BigEndian.PutUint16(payload[24:], value)
	segment := []byte{0xFF, 0xE1, 0, 0}
	binary.BigEndian.PutUint16(segment[2:], uint16(len(payload)+2)) //nolint:gosec // constant size
	return append(segment, payload...)
}
