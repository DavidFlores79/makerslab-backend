// src/services/openaiService.js
const { max } = require("moment");
const { OpenAI } = require("openai");
const { cloudinary } = require("../config/app.config");

// Only chat uploads in our Cloudinary account, without transformations: those can load remote images
const CHAT_IMAGE_ORIGIN = "https://res.cloudinary.com";
const CHAT_IMAGE_PATH = new RegExp(`^/${cloudinary.cloudName}/image/upload/v\\d+/chat/`);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // same limit as uploads
const MAX_TOTAL_IMAGE_BYTES = 20 * 1024 * 1024; // all images of a request
const IMAGES_TIMEOUT_MS = 15000; // all images of a request

// SDK default is 10 min timeout with 2 retries; keep requests bounded
const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  timeout: Number(process.env.OPENAI_TIMEOUT_MS || 60000),
  maxRetries: 1,
});

/**
 * Converts an HTTP(S) URL to a base64 data URL
 * Required for OpenAI Vision API compatibility
 * limits = { bytes, signal } is shared by all images of a request
 */
async function convertUrlToBase64DataUrl(url, limits) {
  const { origin, pathname } = new URL(url);
  if (origin !== CHAT_IMAGE_ORIGIN || !CHAT_IMAGE_PATH.test(pathname)) {
    throw new Error("Image URL is not allowed");
  }
  const response = await fetch(url, { redirect: "error", signal: limits.signal });
  if (!response.ok) {
    throw new Error(`Failed to fetch image (${response.status}): ${url}`);
  }
  const chunks = [];
  const maxBytes = Math.min(MAX_IMAGE_BYTES, limits.bytes);
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new Error("Image is too large");
    }
    chunks.push(chunk);
  }
  limits.bytes -= size;
  const base64 = Buffer.concat(chunks).toString('base64');
  const mimeType = response.headers.get('content-type') || 'image/jpeg';
  return `data:${mimeType};base64,${base64}`;
}

const getChatResponses = async function (
  messages,
  model, // Auto-detect based on content
  max_tokens = 1024
) {
  try {
    // Auto-detect if images are present in messages
    const hasImages = messages.some(msg => 
      Array.isArray(msg.content) && 
      msg.content.some(item => item.type === "input_image")
    );

    // Select model based on content and environment variables
    // OPENAI_MODEL_VISION: for image recognition (default: gpt-4o)
    // OPENAI_MODEL_TEXT: for text-only conversations (default: gpt-4o-mini)
    let selectedModel = model;
    
    if (!selectedModel) {
      // Auto-select based on content using environment variables
      selectedModel = hasImages 
        ? (process.env.OPENAI_MODEL_VISION || "gpt-4o")
        : (process.env.OPENAI_MODEL_TEXT || "gpt-4o-mini");
    } else if (hasImages && !selectedModel.includes("vision") && !selectedModel.includes("4o")) {
      // Override non-vision models when images are present
      const visionModel = process.env.OPENAI_MODEL_VISION || "gpt-4o";
      console.warn(`[OpenAI] Model '${selectedModel}' doesn't support images, switching to ${visionModel}`);
      selectedModel = visionModel;
    }

    console.log("[OpenAI getChatResponses] Model selection:", {
      hasImages,
      selectedModel,
      providedModel: model,
      messagesCount: messages.length
    });

    // Transform messages to OpenAI format, newest first so recent images use the limits first
    const limits = { bytes: MAX_TOTAL_IMAGE_BYTES, signal: AbortSignal.timeout(IMAGES_TIMEOUT_MS) };
    const formattedMessages = [];
    for (const msg of [...messages].reverse()) {
      // If content is already a string, keep it
      if (!Array.isArray(msg.content)) {
        formattedMessages.unshift(msg);
        continue;
      }

      // If content is an array, transform it to OpenAI's expected format
      const content = [];
      for (const item of msg.content) {
        if (item.type === "input_text") {
          content.push({ type: "text", text: item.text });
        } else if (item.type === "input_image") {
          try {
            // ✅ Convert HTTP URL to base64 data URL for OpenAI Vision API
            const url = await convertUrlToBase64DataUrl(item.image_url, limits);
            content.push({ type: "image_url", image_url: { url } });
          } catch (cause) {
            if (msg === messages.at(-1)) {
              throw Object.assign(new Error("Image could not be loaded", { cause }), { code: "IMAGE_UNAVAILABLE" });
            }
            // An old image must not block the rest of the conversation
            content.push({ type: "text", text: "[Imagen no disponible]" });
          }
        } else {
          content.push(item); // pass through if already correct format
        }
      }
      formattedMessages.unshift({ role: msg.role, content });
    }

    // System message should already be first message in formattedMessages
    const resp = await client.chat.completions.create({
      model: selectedModel,
      messages: formattedMessages,
      max_tokens: max_tokens,
    });

    console.log("[OpenAI getChatResponses] Response received:", {
      model: selectedModel,
      usage: resp.usage,
      finishReason: resp.choices?.[0]?.finish_reason
    });

    let content = resp.choices?.[0]?.message?.content ?? null;

    // 🔹 Normaliza cuando viene como array
    if (Array.isArray(content)) {
      content = content
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n");
    }

    return { raw: resp, text: content };
  } catch (err) {
    console.error("[OpenAI] error", err);
    throw err;
  }
};

const getChatCompletion = async function (
  messages,
  model = "gpt-4o",
  max_tokens = 1024
) {
  try {
    console.log("[OpenAI getChatCompletion] Request:", {
      model,
      messagesCount: messages.length,
      max_tokens
    });

    const resp = await client.chat.completions.create({
      model,
      messages,
      max_tokens,
    });

    console.log("[OpenAI getChatCompletion] Response received:", {
      model,
      usage: resp.usage,
      finishReason: resp.choices?.[0]?.finish_reason
    });

    let content = resp.choices?.[0]?.message?.content ?? null;

    // 🔹 Normaliza cuando viene como array
    if (Array.isArray(content)) {
      content = content
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n");
    }

    return { raw: resp, text: content };
  } catch (err) {
    console.error("[OpenAI] error", err);
    throw err;
  }
};

module.exports = { getChatCompletion, getChatResponses };
