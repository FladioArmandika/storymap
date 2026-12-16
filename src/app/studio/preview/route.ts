// The studio's live preview of a story as readers will see it. The page holds no story: the studio frames it
// and posts the project it is editing (see web/app.js, previewStory), so nothing leaves the browser.
import { htmlResponse, viewerPage } from "@/lib/viewer-page";

export const dynamic = "force-static";

export function GET() {
  return htmlResponse(viewerPage({ title: "Preview · Storymap Studio", description: "Your story as readers will see it.", preview: true, noindex: true, footer: "" }), "self", "public, max-age=0, must-revalidate");
}
