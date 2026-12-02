import { createFileRoute } from "@tanstack/react-router";
import { userClient } from "@/lib/ai/agent.server";
import { isMissingMultiTenantSchema, resolveWorkspaceAuthorization } from "@/lib/saas.server";
import { loadWorkspaceSettingsServer } from "@/lib/workspace-settings.server";

// Transcribes what the user says to Nova (Groq Whisper Free or Lovable AI). Signed-in users only.
const MAX_BYTES = 10 * 1024 * 1024;

const err = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function handle(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return err(401, "Please sign in.");
  const sb = userClient(token);
  const { data, error } = await sb.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (error || !userId) return err(401, "Session expired.");

  let workspaceSharedKey: string | undefined;
  let workspaceSharedProvider: string | undefined;
  const workspaceId = request.headers.get("x-workspace-id");
  if (workspaceId && workspaceId !== "ws-platform") {
    try {
      const authz = await resolveWorkspaceAuthorization(sb, userId, workspaceId);
      const { settings } = await loadWorkspaceSettingsServer(sb, workspaceId, authz.ceiling);
      if (!authz.ceiling.aiPolicy.voiceAssistant || !settings.ai.voiceAssistantEnabled) {
        return err(403, "Voice Assistant is disabled for this workspace.");
      }
      const aiSettings = settings.ai as { sharedApiKey?: string; sharedProvider?: string };
      workspaceSharedKey = aiSettings.sharedApiKey;
      workspaceSharedProvider = aiSettings.sharedProvider;
    } catch (e) {
      if (!isMissingMultiTenantSchema(e as { message?: string })) {
        return err(403, (e as Error).message);
      }
    }
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size || file.size > MAX_BYTES)
    return err(400, "Invalid audio.");

  const userKey = request.headers.get("x-user-ai-key") || undefined;
  const userProvider = request.headers.get("x-user-ai-provider") || undefined;

  const groqKey = process.env["GROQ_API_KEY"];
  const openaiKey =
    (userProvider === "openai" ? userKey : undefined) ||
    (workspaceSharedProvider === "openai" ? workspaceSharedKey : undefined) ||
    process.env["OPENAI_API_KEY"];
  const geminiKey =
    (userProvider === "gemini" ? userKey : undefined) ||
    (workspaceSharedProvider === "gemini" ? workspaceSharedKey : undefined) ||
    process.env["GEMINI_API_KEY"] ||
    process.env["GOOGLE_GENERATIVE_AI_API_KEY"];
  const lovableKey = process.env["LOVABLE_API_KEY"];

  const audioBytes = await file.arrayBuffer();
  const audioMime = file.type.startsWith("audio/") ? file.type.split(";")[0]! : "audio/webm";

  // 1. If Free Groq API Key is configured, use lightning-fast Whisper Large V3 Turbo
  if (groqKey) {
    const body = new FormData();
    body.append("model", "whisper-large-v3-turbo");
    body.append("file", new File([audioBytes], "speech.webm", { type: audioMime }));
    body.append("response_format", "verbose_json");

    const upstream = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      signal: request.signal,
      headers: { Authorization: `Bearer ${groqKey}` },
      body,
    });

    if (!upstream.ok)
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { "Content-Type": "application/json" },
      });
    const resData = (await upstream.json()) as { text?: string };
    const text = (resData.text ?? "").trim();
    const sse = `data: ${JSON.stringify({ type: "transcript.text.done", text })}\n\ndata: [DONE]\n\n`;
    return new Response(sse, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
  }

  // 2. OpenAI Whisper if OpenAI key is configured
  if (openaiKey) {
    const body = new FormData();
    body.append("model", "whisper-1");
    body.append(
      "file",
      new File([audioBytes], audioMime.includes("mp4") ? "speech.mp4" : "speech.webm", {
        type: audioMime,
      }),
    );

    const upstream = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      signal: request.signal,
      headers: { Authorization: `Bearer ${openaiKey}` },
      body,
    });

    if (!upstream.ok)
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { "Content-Type": "application/json" },
      });
    const resData = (await upstream.json()) as { text?: string };
    const text = (resData.text ?? "").trim();
    const sse = `data: ${JSON.stringify({ type: "transcript.text.done", text })}\n\ndata: [DONE]\n\n`;
    return new Response(sse, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
  }

  // 3. Gemini Flash audio transcription if Gemini key is configured
  if (geminiKey) {
    const base64Audio = Buffer.from(audioBytes).toString("base64");
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "Transcribe the spoken audio verbatim into plain text. Return only the transcribed words with no commentary or quotes. If there is no speech, return an empty string.",
                },
                {
                  inlineData: {
                    mimeType: audioMime,
                    data: base64Audio,
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
      },
    );

    if (!upstream.ok)
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { "Content-Type": "application/json" },
      });
    const resData = (await upstream.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = (resData.candidates?.[0]?.content?.parts?.[0]?.text ?? "").trim();
    const sse = `data: ${JSON.stringify({ type: "transcript.text.done", text })}\n\ndata: [DONE]\n\n`;
    return new Response(sse, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
  }

  // 4. Otherwise fallback to Lovable AI Gateway if configured
  if (lovableKey) {
    const body = new FormData();
    body.append("model", "openai/gpt-transcribe");
    body.append("file", new File([audioBytes], "speech.webm", { type: audioMime }));
    body.append("response_format", "json");
    body.append("stream", "true");

    const upstream = await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", {
      method: "POST",
      signal: request.signal,
      headers: { Authorization: `Bearer ${lovableKey}` },
      body,
    });
    if (!upstream.ok || !upstream.body)
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { "Content-Type": "application/json" },
      });
    return new Response(upstream.body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
  }

  return err(
    500,
    "Voice transcription is not configured. Please add a Gemini, OpenAI, or Groq API key in AI Settings or .env.",
  );
}

export const Route = createFileRoute("/api/stt")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handle(request).catch((e) =>
          request.signal.aborted
            ? new Response(null, { status: 499 })
            : err(502, (e as Error).message),
        ),
    },
  },
});
