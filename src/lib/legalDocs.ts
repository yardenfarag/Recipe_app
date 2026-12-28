import { SUPPORT_EMAIL } from '@/lib/legal';

export const LEGAL_DOC_IDS = ['privacy', 'terms', 'delete-account', 'delete-data'] as const;

export type LegalDocId = (typeof LEGAL_DOC_IDS)[number];

export type LegalHref = `/legal/${LegalDocId}`;

type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'link'; text: string; to: LegalHref | `mailto:${string}` };

type Block =
  | { kind: 'card' | 'p'; parts: Inline[] }
  | { kind: 'h2'; text: string }
  | { kind: 'ul' | 'ol'; items: Inline[][] };

export type LegalDoc = {
  id: LegalDocId;
  title: string;
  meta: string;
  blocks: Block[];
  related: { label: string; to: LegalHref }[];
};

const mail = `mailto:${SUPPORT_EMAIL}` as const;
const deleteMail = `mailto:${SUPPORT_EMAIL}?subject=Pinch%20account%20deletion` as const;
const dataMail = `mailto:${SUPPORT_EMAIL}?subject=Pinch%20data%20deletion` as const;

function text(value: string): Inline {
  return { kind: 'text', text: value };
}

function strong(value: string): Inline {
  return { kind: 'strong', text: value };
}

function link(label: string, to: Inline extends { kind: 'link' } ? never : LegalHref | `mailto:${string}`): Inline {
  return { kind: 'link', text: label, to };
}

const DOCS: Record<LegalDocId, LegalDoc> = {
  privacy: {
    id: 'privacy',
    title: 'Privacy Policy',
    meta: 'Last updated: December 28, 2026',
    blocks: [
      {
        kind: 'card',
        parts: [
          text(
            'Pinch (“we”, “us”) helps you extract structured recipes from social video URLs. This policy explains what we collect, how we use it, and your choices.',
          ),
        ],
      },
      { kind: 'h2', text: 'Data we collect' },
      {
        kind: 'ul',
        items: [
          [strong('Account:'), text(' email address when you sign up with email, Apple, or Google; optional profile photo.')],
          [strong('Recipes & library:'), text(' saved recipes, collections, shopping list items, favorites, and related metadata you create in the app.')],
          [strong('Credits & AI usage:'), text(' your recipe credit balance, credit pack purchases, and a ledger of AI actions (import, remix, translation, etc.) used to run free allowances and paid credits.')],
          [strong('App activity:'), text(' which screens you open and which buttons you tap, sign-ins and sign-ups, with a random session id, your account or install id, device platform and app version. We never record what you type. Only Pinch admins can see it.')],
          [strong('Product events:'), text(' a few milestones, such as saving a recipe or finishing onboarding, with your install id, your account once you sign in (linking what you did before signing up), and your country (from your network or device region).')],
          [strong('Guest device limits:'), text(' a local install identifier and guest extraction/save limits on your device before you create an account.')],
          [strong('Content you submit:'), text(' links you paste or share into Pinch, photos you take or pick (such as a cookbook page, a dish for Guess the recipe, or your fridge), and text you type, such as a custom remix request or a recipe you write, so we can make and store your recipes.')],
          [strong('Kitchen preferences:'), text(' diets, allergies and foods you don’t like, if you choose to add them. Allergies can be health information. We use them only to flag and adapt recipes for you, and they are sent with a request when you ask Pinch to adapt a recipe or ask Pinchat a question about one. They are never part of App activity.')],
          [
            strong('Questions to Pinchat:'),
            text(
              ' when you ask Pinchat about a recipe, your question, the recipe, the step you are on, your allergies, diets, pets, appliances and units, and any photo you add are sent to AI services that write the answer. Location and other hidden details are removed from a photo before it is sent. We do not store your questions, the answers or your photos: the conversation is kept only on your device for 24 hours, and is removed when you sign out. We keep how many questions you asked each day (for the daily limit) and figures such as how long an answer took and what it cost, with none of its words. A thumbs up or down is saved without your account. If you choose “Report this answer”, that one question and answer, your note, and your photo only if you tick the box, are sent to the Pinch team.',
            ),
          ],
          [
            strong('Read aloud:'),
            text(
              ' when you have a cooking step or an answer read aloud, your browser or phone speaks it with its own voices. Some browsers, such as Chrome and Edge, have voices that run on their maker’s servers (Google, Microsoft); when one of those reads, the browser sends it the text being read. Pinch sends them nothing else and gets nothing back. On the web, an answer from Pinchat is read in Pinchat’s own voice instead: the text of that answer is sent to a voice service (ElevenLabs, through OpenRouter) that turns it into sound. Only the text is sent, without your name or account, and Pinch keeps neither the text nor the sound. When that voice can’t be had, your browser’s voice reads the answer.',
            ),
          ],
          [
            strong('Talking to Pinchat:'),
            text(
              ' in the web app you can ask Pinchat out loud. Your browser turns your voice into text, and may send the sound to its maker (Google, Apple or Microsoft) to do it. Pinch receives only the text, which is then treated like a question you typed. The microphone is used only while conversation mode is on, and it turns itself off after a minute of quiet, when you close Pinchat or when you leave the tab.',
            ),
          ],
          [strong('Support & feedback:'), text(' messages you send us, your email, and device details (app version, OS, device model and language) so we can reply and fix problems.')],
        ],
      },
      { kind: 'h2', text: 'How we use data' },
      {
        kind: 'ul',
        items: [
          [text('Provide recipe extraction, remix, translation, and substitutions.')],
          [text('Answer your questions about a recipe while you cook (Pinchat).')],
          [text('Sync your library across devices when signed in.')],
          [text('Enforce free allowances, process credit pack purchases, and prevent abuse.')],
          [text('Understand how Pinch is used and diagnose problems, using app activity and product events.')],
          [text('Respond to support requests and feedback you send us.')],
          [text('Send account emails in your app language: sign-in and password reset codes, a welcome email when you join, and a confirmation for each credit pack you buy.')],
        ],
      },
      { kind: 'h2', text: 'Third parties' },
      {
        kind: 'ul',
        items: [
          [strong('Supabase'), text(' — authentication, database, and file storage.')],
          [
            strong('OpenRouter'),
            text(
              ' — routes AI requests (reading recipes from posts, videos and photos, looking for a recipe whose page can’t be opened, translation, remixes, substitutions, Pinchat’s answers and the voice that reads them aloud) to the model providers OpenAI, Anthropic, Google, Mistral, Alibaba (Qwen), TypeSafe and ElevenLabs. We ask OpenRouter to use only providers that do not store or train on request data.',
            ),
          ],
          [strong('ScrapeCreators'), text(' — metadata for some Instagram/TikTok URLs.')],
          [
            strong('Brave Search'),
            text(
              ' — when a recipe page you share can’t be opened, it may receive the site’s name and the words in the page’s address, to find the same recipe elsewhere. It never receives your account, email or kitchen profile.',
            ),
          ],
          [strong('Apple / Google'), text(' — optional sign-in providers.')],
          [strong('YouTube Data API'), text(' — optional metadata for YouTube links.')],
          [strong('RevenueCat'), text(' — processes credit pack purchases made through Apple and Google; it receives your account id and purchase details.')],
          [strong('Polar'), text(' — sells credit packs bought on pinch-app.io as our reseller and merchant of record; it receives your account id, email, billing country and payment details.')],
          [strong('Resend'), text(' — sends Pinch’s emails from pinch-app.io; it receives your email address and the content of each email.')],
        ],
      },
      {
        kind: 'p',
        parts: [
          text('We do not sell your personal information. Provider processing is limited to operating Pinch.'),
        ],
      },
      { kind: 'h2', text: 'Retention' },
      {
        kind: 'p',
        parts: [
          text(
            'We keep account, library and app activity data while your account exists, and delete it when you delete your account. Photos you upload to Snap or Guess the recipe are stored when you send them and kept until you delete your account, even if no recipe is made or you later delete the recipe. Photos of your fridge, freezer or cupboards for your pantry are read and not stored: only the list of food you save is kept, until you remove it or delete your account. When you use your phone\'s camera for the web app, the photo waits on our servers until your computer picks it up, at most about 15 minutes, and is then deleted. App activity from people who never create an account is linked only to a random install id and has no fixed deletion date. Product events are deleted after 13 months. Answers you report from Pinchat are deleted after 90 days, or sooner once we have read them. When a link you share can\'t be imported, we keep the link and the reason for 30 days after the last try, so we can fix the problem or add the recipe to your Library. Aggregated or anonymized usage events may be retained after deletion for cost and abuse analysis. Guest data stays on your device until you clear app data or migrate to an account.',
          ),
        ],
      },
      { kind: 'h2', text: 'Your choices' },
      {
        kind: 'ul',
        items: [
          [text('Delete your account anytime in the app: '), strong('Settings → Delete account'), text('.')],
          [
            text('Or follow the instructions to '),
            link('delete your data', '/legal/delete-data'),
            text(' (keep the account) or '),
            link('delete your account', '/legal/delete-account'),
            text('.'),
          ],
          [text('Contact us at '), link(SUPPORT_EMAIL, mail), text('.')],
        ],
      },
      { kind: 'h2', text: 'Children' },
      {
        kind: 'p',
        parts: [text('Pinch is not directed at children under 13. Do not create an account if you are under 13.')],
      },
      { kind: 'h2', text: 'Changes' },
      {
        kind: 'p',
        parts: [
          text(
            'We may update this policy. The “Last updated” date above will change when we do. Continued use after updates means you accept the revised policy.',
          ),
        ],
      },
    ],
    related: [
      { label: 'Terms of Use', to: '/legal/terms' },
      { label: 'Delete data', to: '/legal/delete-data' },
      { label: 'Delete account', to: '/legal/delete-account' },
    ],
  },
  terms: {
    id: 'terms',
    title: 'Terms of Use',
    meta: 'Last updated: November 22, 2026',
    blocks: [
      {
        kind: 'card',
        parts: [
          text(
            'These Terms govern your use of the Pinch mobile app. By using Pinch you agree to them. If you do not agree, do not use the app.',
          ),
        ],
      },
      { kind: 'h2', text: 'The service' },
      {
        kind: 'p',
        parts: [
          text(
            'Pinch extracts structured recipes from public social video URLs (for example YouTube, Instagram, and TikTok) using automated systems, then lets you save, scale, remix, and organize recipes. Results are estimates and may be incomplete or inaccurate — always use your own judgment when cooking.',
          ),
        ],
      },
      { kind: 'h2', text: 'Accounts' },
      {
        kind: 'p',
        parts: [
          text(
            'You may use limited guest features on a device. Creating an account lets you sync recipes and receive a free token allowance for AI actions. You are responsible for keeping your sign-in credentials secure.',
          ),
        ],
      },
      { kind: 'h2', text: 'Acceptable use' },
      {
        kind: 'ul',
        items: [
          [text('Only submit URLs you are allowed to access.')],
          [text('Do not abuse, reverse engineer, or overload the service.')],
          [text('Do not use Pinch for unlawful or harmful purposes.')],
          [text('Respect third-party platform terms when sharing content into Pinch.')],
        ],
      },
      { kind: 'h2', text: 'Credits & purchases' },
      { kind: 'p', parts: [text('You get a free allowance of recipe credits each month. You can also buy one-time credit packs. Purchased credits don’t expire and have no cash value.')] },
      { kind: 'p', parts: [text('In the iPhone and Android apps, Apple or Google processes the payment. On pinch-app.io, our order process is conducted by our online reseller Polar Software, Inc. (Polar). Polar is the Merchant of Record for all our web orders: it processes the payment, issues the receipt and handles refunds, under its Buyer Terms.')] },
      { kind: 'p', parts: [text('Refunds follow our Refund Policy. When a purchase is refunded or charged back, the credits from that pack are removed from your balance.')] },
      { kind: 'h2', text: 'Intellectual property' },
      {
        kind: 'p',
        parts: [
          text(
            'Pinch’s branding, app design, and software are owned by us. Recipe text generated for you is provided for personal use. Original video content remains owned by its creators / platforms.',
          ),
        ],
      },
      { kind: 'h2', text: 'Disclaimers' },
      {
        kind: 'p',
        parts: [
          text(
            'Pinch is provided “as is” without warranties of any kind. We do not guarantee uninterrupted service, extraction quality, calorie and nutrition accuracy, allergen safety, or fitness for a particular purpose. Cooking involves risk — verify ingredients and methods yourself. If you add allergies or foods you avoid, Pinch flags and adapts recipes as a convenience only. It can miss an ingredient, so always check the ingredients and product labels yourself. Pinch does not give medical advice.',
          ),
        ],
      },
      { kind: 'h2', text: 'Limitation of liability' },
      {
        kind: 'p',
        parts: [
          text(
            'To the fullest extent permitted by law, we are not liable for indirect, incidental, or consequential damages arising from your use of Pinch, including food safety outcomes or loss of data.',
          ),
        ],
      },
      { kind: 'h2', text: 'Termination' },
      {
        kind: 'p',
        parts: [
          text('You may delete your account at any time (in-app Settings or '),
          link('these instructions', '/legal/delete-account'),
          text('). We may suspend access for abuse or Terms violations.'),
        ],
      },
      { kind: 'h2', text: 'Contact' },
      {
        kind: 'p',
        parts: [text('Questions: '), link(SUPPORT_EMAIL, mail)],
      },
    ],
    related: [
      { label: 'Privacy Policy', to: '/legal/privacy' },
      { label: 'Delete account', to: '/legal/delete-account' },
    ],
  },
  'delete-account': {
    id: 'delete-account',
    title: 'Delete your account',
    meta: 'How to remove your Pinch account and associated data',
    blocks: [
      {
        kind: 'card',
        parts: [text('You can permanently delete your Pinch account and personal data. This cannot be undone.')],
      },
      { kind: 'h2', text: 'In the app (recommended)' },
      {
        kind: 'ol',
        items: [
          [text('Open '), strong('Pinch'), text(' and sign in.')],
          [text('Go to '), strong('Settings'), text('.')],
          [text('Tap '), strong('Delete account'), text(' and confirm.')],
        ],
      },
      {
        kind: 'p',
        parts: [
          text(
            'If you signed in with Apple, the app may ask you to confirm with Apple so we can revoke Sign in with Apple access.',
          ),
        ],
      },
      { kind: 'h2', text: 'What we delete' },
      {
        kind: 'ul',
        items: [
          [text('Your auth account and profile')],
          [text('Saved recipes, collections, and shopping list items')],
          [text('Profile photo stored for your account')],
          [text('Photos you uploaded to Snap or Guess the recipe')],
          [text('Token balance and personal token ledger entries')],
        ],
      },
      {
        kind: 'p',
        parts: [
          text(
            'Anonymized usage metrics (without your user id) may remain for operating the service. Shared recipe thumbnail files keyed by video id are not unique to your account and may remain.',
          ),
        ],
      },
      { kind: 'h2', text: 'Without the app installed' },
      {
        kind: 'p',
        parts: [
          text('Email '),
          link(SUPPORT_EMAIL, deleteMail),
          text(' from the address on your account with the subject '),
          strong('Pinch account deletion'),
          text(
            '. Include the email tied to your Pinch account. We will confirm and delete within a reasonable time (typically within 7 days).',
          ),
        ],
      },
      { kind: 'h2', text: 'Guest data on a device' },
      {
        kind: 'p',
        parts: [
          text(
            'Guest recipes and limits live on the device. Clear Pinch app storage or uninstall the app to remove local guest data.',
          ),
        ],
      },
    ],
    related: [
      { label: 'Delete data', to: '/legal/delete-data' },
      { label: 'Privacy Policy', to: '/legal/privacy' },
      { label: 'Terms of Use', to: '/legal/terms' },
    ],
  },
  'delete-data': {
    id: 'delete-data',
    title: 'Delete your data',
    meta: 'How to remove Pinch data without deleting your account',
    blocks: [
      {
        kind: 'card',
        parts: [
          text('You can delete some or all of the data stored with your '),
          strong('Pinch'),
          text(' account and keep the account itself. To close the account as well, use '),
          link('Delete your account', '/legal/delete-account'),
          text('.'),
        ],
      },
      { kind: 'h2', text: 'In the app (recommended)' },
      {
        kind: 'p',
        parts: [text('Open '), strong('Pinch'), text(' and sign in, then:')],
      },
      {
        kind: 'ol',
        items: [
          [strong('Recipes:'), text(' Library → tap the ⋯ menu on a recipe → '), strong('Delete'), text('.')],
          [strong('Collections:'), text(' Library → open a collection → '), strong('Delete collection'), text('. Recipes stay in your library unless you delete them separately.')],
          [strong('Shopping list:'), text(' List → remove items, '), strong('Clear checked'), text(', or '), strong('Clear list'), text('.')],
          [strong('Profile photo:'), text(' Settings → change your photo to replace the one on file.')],
        ],
      },
      { kind: 'p', parts: [text('These deletions take effect immediately and cannot be undone.')] },
      { kind: 'h2', text: 'Request deletion by email' },
      {
        kind: 'p',
        parts: [
          text('If you cannot use the app, email '),
          link(SUPPORT_EMAIL, dataMail),
          text(' from the address on your Pinch account with the subject '),
          strong('Pinch data deletion'),
          text('. Say which data to remove (for example recipes, shopping list, profile photo, or all of it) and that you want to '),
          strong('keep the account'),
          text('. We will confirm and complete the request typically within 7 days.'),
        ],
      },
      { kind: 'h2', text: 'What we delete' },
      {
        kind: 'ul',
        items: [
          [text('The recipes, collections, list items, or photo you asked to remove')],
          [text('Related metadata for those items (tags, favorites, token ledger lines tied to a deleted recipe, where applicable)')],
        ],
      },
      { kind: 'h2', text: 'What we keep' },
      {
        kind: 'ul',
        items: [
          [text('Your Pinch account, email, and sign-in providers, unless you also delete the account')],
          [text('Any recipes, lists, collections, and photo you did not ask to delete')],
          [text('Token / credit balance, unless you ask us to reset it')],
          [text('Anonymized usage metrics (without your user id) may remain for operating the service')],
          [text('Shared recipe thumbnail files keyed by video id are not unique to your account and may remain')],
        ],
      },
      { kind: 'h2', text: 'Guest data on a device' },
      {
        kind: 'p',
        parts: [
          text(
            'Guest recipes and limits live on the device. Clear Pinch app storage or uninstall the app to remove local guest data.',
          ),
        ],
      },
    ],
    related: [
      { label: 'Delete account', to: '/legal/delete-account' },
      { label: 'Privacy Policy', to: '/legal/privacy' },
    ],
  },
};

export function isLegalDocId(value: string): value is LegalDocId {
  return (LEGAL_DOC_IDS as readonly string[]).includes(value);
}

export function legalDoc(id: string): LegalDoc | null {
  return isLegalDocId(id) ? DOCS[id] : null;
}

export function legalHref(id: LegalDocId): LegalHref {
  return `/legal/${id}`;
}
