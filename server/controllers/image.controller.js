import { generateCloudflareImage } from "../services/ai/providers/cloudflare-image.provider.js";
import {
  commitPublicQuota,
  releasePublicQuota,
  reservePublicQuota,
} from "../services/quota/requestQuota.js";
import { errorCodeForStatus } from "../utils/http.js";

export async function generateImageController(req, res) {
  const controller = new AbortController();
  let quotaCommitted = false;
  const reservation = reservePublicQuota({
    scope: "image",
    visitorId: req.codaroxVisitorId,
    ip: req.ip,
  });

  if (!reservation.ok) {
    if (reservation.retryAfterMs > 0) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil(reservation.retryAfterMs / 1000))));
    }
    return res.status(reservation.status || 429).json({
      code: "public_quota_exceeded",
      error: reservation.error,
      retryAfterMs: Number(reservation.retryAfterMs || 0),
      quota: reservation.quota,
    });
  }

  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const result = await generateCloudflareImage({
      prompt: req.body?.prompt,
      sourceImage: req.body?.sourceImage,
      aspectRatio: req.body?.aspectRatio,
      signal: controller.signal,
    });

    if (!result.ok) {
      const quota = releasePublicQuota({
        scope: "image",
        visitorId: req.codaroxVisitorId,
        reservationId: reservation.reservationId,
      });
      const status = result.status || 502;

      return res.status(status).json({
        code: errorCodeForStatus(status),
        error: result.error || "Unable to generate image.",
        quota,
      });
    }

    const quota = commitPublicQuota({
      scope: "image",
      visitorId: req.codaroxVisitorId,
      reservationId: reservation.reservationId,
    });
    quotaCommitted = true;

    return res.json({
      ok: true,
      provider: result.provider,
      model: result.model,
      mimeType: result.mimeType,
      dataUrl: result.dataUrl,
      mode: result.mode,
      usage: result.usage,
      quota,
    });
  } catch (error) {
    if (!quotaCommitted) {
      releasePublicQuota({
        scope: "image",
        visitorId: req.codaroxVisitorId,
        reservationId: reservation.reservationId,
      });
    }

    if (error?.name === "AbortError") return;
    console.error("Image generation controller error:", error);

    return res.status(502).json({
      code: "provider_error",
      error: "Unable to generate image.",
    });
  }
}
