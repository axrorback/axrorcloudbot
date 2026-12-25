import { CKEditor } from "@ckeditor/ckeditor5-react";
import {
  Alignment,
  Autoformat,
  BlockQuote,
  Bold,
  ClassicEditor,
  Code,
  CodeBlock,
  Essentials,
  FileRepository,
  FindAndReplace,
  GeneralHtmlSupport,
  Heading,
  Highlight,
  HorizontalLine,
  ImageBlock,
  ImageCaption,
  ImageInline,
  ImageInsert,
  ImageResize,
  ImageStyle,
  ImageTextAlternative,
  ImageToolbar,
  ImageUpload,
  Italic,
  Link,
  LinkImage,
  List,
  MediaEmbed,
  Paragraph,
  PasteFromOffice,
  RemoveFormat,
  Strikethrough,
  Table,
  TableCaption,
  TableColumnResize,
  TableToolbar,
  TextTransformation,
  Underline,
  WordCount,
  type Editor,
  type EditorConfig,
  type FileLoader,
} from "ckeditor5";
import translations from "ckeditor5/translations/uz.js";
import "ckeditor5/ckeditor5.css";
import { uploadMedia } from "@/api/media";
import { config } from "@/lib/config";
import { errorText } from "@/lib/format";

/** Sends pasted, dropped and picked images to the media library. */
function uploads(editor: Editor) {
  editor.plugins.get(FileRepository).createUploadAdapter = (loader: FileLoader) => {
    const stop = new AbortController();
    return {
      async upload() {
        const file = await loader.file;
        try {
          // The address is signed for the editor; the server removes the signature on save.
          return { default: (await uploadMedia(file!, stop.signal)).url };
        } catch (error) {
          throw errorText(error); // CKEditor shows a thrown string to the person
        }
      },
      abort: () => stop.abort(),
    };
  };
}

const LANGUAGES: Record<string, string> = {
  plaintext: "Oddiy matn", go: "Go", python: "Python", javascript: "JavaScript", typescript: "TypeScript", bash: "Bash",
  sql: "SQL", yaml: "YAML", json: "JSON", dockerfile: "Dockerfile", nginx: "Nginx", html: "HTML", css: "CSS", ini: "INI / TOML",
  java: "Java", c: "C", cpp: "C++", cs: "C#", php: "PHP", ruby: "Ruby", rust: "Rust", xml: "XML", diff: "Diff",
};

const ARTICLE: EditorConfig = {
  plugins: [
    Alignment, Autoformat, BlockQuote, Bold, Code, CodeBlock, Essentials, FindAndReplace, GeneralHtmlSupport, Heading, Highlight,
    HorizontalLine, ImageBlock, ImageCaption, ImageInline, ImageInsert, ImageResize, ImageStyle, ImageTextAlternative, ImageToolbar,
    ImageUpload, Italic, Link, LinkImage, List, MediaEmbed, Paragraph, PasteFromOffice, RemoveFormat, Strikethrough, Table, TableCaption,
    TableColumnResize, TableToolbar, TextTransformation, Underline, WordCount,
  ],
  extraPlugins: [uploads],
  toolbar: {
    items: [
      "undo", "redo", "|", "heading", "|", "bold", "italic", "underline", "strikethrough", "code", "highlight", "removeFormat", "|",
      "alignment", "bulletedList", "numberedList", "|", "link", "insertImage", "mediaEmbed", "insertTable", "codeBlock", "blockQuote",
      "horizontalLine", "|", "findAndReplace",
    ],
    shouldNotGroupWhenFull: true,
  },
  heading: {
    options: [
      { model: "paragraph", title: "Matn", class: "ck-heading_paragraph" },
      { model: "heading2", view: "h2", title: "Sarlavha 2", class: "ck-heading_heading2" },
      { model: "heading3", view: "h3", title: "Sarlavha 3", class: "ck-heading_heading3" },
      { model: "heading4", view: "h4", title: "Sarlavha 4", class: "ck-heading_heading4" },
    ],
  },
  image: {
    toolbar: ["toggleImageCaption", "imageTextAlternative", "|", "imageStyle:inline", "imageStyle:block", "imageStyle:side", "|", "resizeImage", "linkImage"],
    upload: { types: ["jpeg", "png", "gif", "webp"] },
    insert: { integrations: ["upload"] },
  },
  table: { contentToolbar: ["tableColumn", "tableRow", "mergeTableCells", "toggleTableCaption"], defaultHeadings: { rows: 1 } },
  codeBlock: { languages: Object.entries(LANGUAGES).map(([language, label]) => ({ language, label })) },
  link: { defaultProtocol: "https://" },
  // Only hosts that the reader can play.
  mediaEmbed: {
    removeProviders: ["dailymotion", "spotify", "instagram", "twitter", "googleMaps", "flickr", "facebook"],
  },
  // Uploaded video and audio files, inserted from the library.
  htmlSupport: { allow: [{ name: /^(video|audio)$/, attributes: { src: true, controls: true, width: true, height: true } }] },
};

const SIMPLE: EditorConfig = {
  plugins: [Autoformat, Bold, Essentials, Italic, Link, List, Paragraph, PasteFromOffice, Underline],
  toolbar: ["undo", "redo", "|", "bold", "italic", "underline", "|", "bulletedList", "numberedList", "link"],
  link: { defaultProtocol: "https://" },
};

interface Props {
  label: string;
  initial: string;
  simple?: boolean;
  onChange: (html: string) => void;
  onReady?: (editor: Editor) => void;
  onWords?: (words: number) => void;
}

/** CKEditor 5 under GPL-2.0-or-later, or a commercial license when a key is configured. */
export default function RichEditor({ label, initial, simple, onChange, onReady, onWords }: Props) {
  return (
    <div className={`editor article-text ${simple ? "compact" : ""}`}>
      <CKEditor
        editor={ClassicEditor}
        config={{
          ...(simple ? SIMPLE : ARTICLE),
          licenseKey: config.ckeditor_license_key,
          language: "uz",
          translations: [translations],
          initialData: initial,
          label,
          ...(onWords && { wordCount: { onUpdate: ({ words }: { words: number }) => onWords(words) } }),
        }}
        onReady={(editor) => {
          editor.editing.view.change((writer) => {
            const root = editor.editing.view.document.getRoot();
            if (root) writer.addClass("article-body", root);
          });
          onReady?.(editor);
        }}
        onChange={(_event, editor) => onChange(editor.getData())}
      />
    </div>
  );
}
