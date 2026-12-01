import { getStore } from "@netlify/blobs";
import { timingSafeEqual } from "node:crypto";

const CATEGORIES = ["Blog", "Consulting", "Research", "Learn"];
const MAX_PRESENTATION_SIZE = 5 * 1024 * 1024;
const PRESENTATION_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const clean = (v, max) => String(v ?? "").trim().slice(0, max);
const cleanUrl = (v) => {
  try {
    const u = new URL(String(v ?? "").trim());
    return ["http:", "https:"].includes(u.protocol) ? u.toString() : "";
  } catch {
    return "";
  }
};

export default async (req) => {
  const store = getStore({ name: "projects", consistency: "strong" });
  const presentations = getStore({ name: "presentations", consistency: "strong" });

  if (req.method === "GET") {
    const presentationId = new URL(req.url).searchParams.get("presentation");
    if (presentationId) {
      if (!/^[\da-f-]{36}$/i.test(presentationId)) return json({ error: "Presentation not found." }, 404);
      const file = await presentations.get(presentationId, { type: "arrayBuffer" });
      if (!file) return json({ error: "Presentation not found." }, 404);
      return new Response(file, {
        headers: {
          "Content-Type": PRESENTATION_TYPE,
          "Content-Disposition": 'inline; filename="presentation.pptx"',
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }
    const { blobs } = await store.list();
    const items = (
      await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))
    ).filter(Boolean);
    items.sort((a, b) => b.createdAt - a.createdAt);
    return json(items);
  }

  if (req.method === "DELETE") {
    const expectedPassword = process.env.PROJECT_DELETE_PASSWORD;
    if (!expectedPassword) {
      console.error("PROJECT_DELETE_PASSWORD is not configured");
      return json({ error: "Project deletion is not configured." }, 503);
    }

    const authorization = req.headers.get("authorization") ?? "";
    const suppliedPassword = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    const supplied = Buffer.from(suppliedPassword);
    const expected = Buffer.from(expectedPassword);
    if (!supplied.length || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return json({ error: "Incorrect deletion password." }, 403);
    }

    const id = new URL(req.url).searchParams.get("id");
    if (!id || !/^[\da-f-]{36}$/i.test(id)) return json({ error: "Project not found." }, 404);
    const project = await store.get(id, { type: "json" });
    if (!project) return json({ error: "Project not found." }, 404);

    try {
      await Promise.all([store.delete(id), presentations.delete(id)]);
    } catch (error) {
      console.error("Could not delete project", error);
      return json({ error: "Could not delete project. Please try again." }, 500);
    }
    return json({ ok: true });
  }

  if (req.method === "POST") {
    let body;
    try { body = await req.formData(); } catch { return json({ error: "Bad request" }, 400); }
    if (body.get("website")) return json({ ok: true }); // honeypot for bots

    const file = body.get("pptx");
    if (typeof file === "string" && file.trim()) {
      return json({ error: "Upload a .pptx file, not text." }, 400);
    }
    const presentationFile = file && typeof file !== "string" && file.size > 0 ? file : null;
    if (presentationFile) {
      if (typeof presentationFile.arrayBuffer !== "function" || !presentationFile.name.toLowerCase().endsWith(".pptx")) {
        return json({ error: "Upload a .pptx presentation file." }, 400);
      }
      if (presentationFile.size > MAX_PRESENTATION_SIZE) {
        return json({ error: "The PPTX file must be no larger than 5 MB." }, 400);
      }
      if (presentationFile.type && presentationFile.type !== PRESENTATION_TYPE && presentationFile.type !== "application/zip" && presentationFile.type !== "application/x-zip-compressed") {
        return json({ error: "The uploaded file must be a PowerPoint presentation (.pptx)." }, 400);
      }
      const signature = new Uint8Array(await presentationFile.slice(0, 4).arrayBuffer());
      if (signature[0] !== 0x50 || signature[1] !== 0x4b || signature[2] !== 0x03 || signature[3] !== 0x04) {
        return json({ error: "The uploaded file is not a valid .pptx file." }, 400);
      }
    }

    const category = String(body.get("category") ?? "").trim();
    if (category && !CATEGORIES.includes(category)) {
      return json({ error: "Choose a valid category." }, 400);
    }

    const project = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      title: clean(body.get("title"), 100),
      team: clean(body.get("team"), 100),
      members: clean(body.get("members"), 200),
      category,
      description: clean(body.get("description"), 600),
      link: cleanUrl(body.get("link")),
      github: cleanUrl(body.get("github")),
      hasPresentation: Boolean(presentationFile),
    };
    if (!project.title || !project.team || !project.description) {
      return json({ error: "Title, team, and description are required." }, 400);
    }
    try {
      if (presentationFile) await presentations.set(project.id, presentationFile);
      await store.setJSON(project.id, project);
    } catch (error) {
      console.error("Could not save project submission", error);
      if (presentationFile) {
        try {
          await presentations.delete(project.id);
        } catch (cleanupError) {
          console.error("Could not remove incomplete presentation upload", cleanupError);
        }
      }
      return json({ error: "Could not save your project. Please try again." }, 500);
    }
    return json(project, 201);
  }

  return json({ error: "Method not allowed" }, 405);
};

export const config = { path: "/api/projects" };
