import { HttpError } from '../core/httpError.ts';
import { type ClarificationReply, sanitizeClarificationReply, sanitizeDishGuess } from './clarifyingQuestions.ts';

/**
 * invent-recipe's request, read from `{ url | image_base64, guest_install_id?, language?, already_gated?,
 * can_clarify?, clarification?: { answers, skipped }, dish_guess? }`.
 */
export interface InventRequest {
  url: string;
  imageBase64: string | null;
  imageMime: string;
  guestInstallId: string | null;
  /** The app's id for this invent (it keys the credit reservation), else a new random one. */
  requestId: string;
  language: string;
  alreadyGated: boolean;
  canClarify: boolean;
  clarificationReply: ClarificationReply | null;
  /** The first call's dish guess, echoed back by the app with the clarification (PIN-64). */
  echoedDishGuess: string;
}

const invalidJson = HttpError.legacy(400, 'Invalid JSON body');

/**
 * Reads invent-recipe's request, before sign-in, credits or any model call. Moved here unchanged from
 * invent-recipe/index.ts (PIN-34). A photo over 2 MB gets the old `{ error }` 400. Like the code it came from, a body
 * that isn't an object (`null`, say) is answered as invalid JSON.
 */
export function parseInventRequest(raw: unknown): InventRequest {
  let url = '';
  let imageBase64: string | null = null;
  let imageMime = 'image/jpeg';
  let guestInstallId: string | null = null;
  let requestId: string = crypto.randomUUID();
  let language = 'en';
  let alreadyGated = false;
  let canClarify = false;
  let clarificationReply: ClarificationReply | null = null;
  let echoedDishGuess = '';
  try {
    // deno-lint-ignore no-explicit-any
    const body = raw as any;
    url = String(body.url ?? '').trim();
    const rawImage = body.image_base64 ?? body.imageBase64;
    if (typeof rawImage === 'string' && rawImage.trim().length > 80) {
      const trimmed = rawImage.trim();
      const dataUrl = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (dataUrl) {
        imageMime = dataUrl[1];
        imageBase64 = dataUrl[2];
      } else {
        imageBase64 = trimmed.replace(/\s/g, '');
        if (typeof body.image_mime === 'string' && body.image_mime.startsWith('image/')) {
          imageMime = body.image_mime;
        }
      }
      if (imageBase64.length > 2_000_000) {
        throw HttpError.legacy(400, 'Image is too large. Try a smaller photo.');
      }
    }
    const rawInstall = body.guest_install_id ?? body.guestInstallId;
    if (typeof rawInstall === 'string' && rawInstall.trim().length >= 8) {
      guestInstallId = rawInstall.trim().slice(0, 128);
    }
    const rawRequestId = body.request_id ?? body.requestId;
    if (typeof rawRequestId === 'string' && rawRequestId.trim().length >= 8) {
      requestId = rawRequestId.trim().slice(0, 128);
    }
    if (typeof body.language === 'string' && /^[a-z]{2}$/i.test(body.language.trim())) {
      language = body.language.trim().toLowerCase();
    }
    alreadyGated = body.already_gated === true || body.alreadyGated === true;
    canClarify = body.can_clarify === true;
    clarificationReply = sanitizeClarificationReply(body.clarification);
    echoedDishGuess = sanitizeDishGuess(body.dish_guess);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw invalidJson;
  }

  if (!url && !imageBase64) {
    throw HttpError.legacy(400, 'Missing "url" or "image_base64" in request body');
  }

  return {
    url,
    imageBase64,
    imageMime,
    guestInstallId,
    requestId,
    language,
    alreadyGated,
    canClarify,
    clarificationReply,
    echoedDishGuess,
  };
}
