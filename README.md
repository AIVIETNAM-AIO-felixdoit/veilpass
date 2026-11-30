# 🛡️ VeilPass

**Use cloud AI on sensitive text, while the private data stays on your device.**

VeilPass is a web app built on **Firebase AI Logic hybrid inference**. Gemini Nano runs **on-device** as a privacy guard: it replaces names, addresses, emails, phone numbers, card numbers and IDs with placeholders like `[PERSON_1]`. Only the veiled text is ever sent to an AI model. When the answer comes back, VeilPass puts the real values back **locally**.

> **Live demo:** https://veilpass-a51f3.web.app (open in desktop Chrome with Gemini Nano for the on-device path)
>
> **Demo video:** https://youtu.be/STsN9xofjxk
>
> Submission for **#BuildHybridAI 2026**. Platform: **Web (Chrome)**.

---

## The problem

Support agents, HR staff, recruiters, accountants and lawyers paste customer emails, tickets and contracts into cloud chatbots every day to summarize them or draft a reply. Every paste can send someone's name, phone number, bank card or address to a third-party server. Many companies respond by banning AI tools outright, and then people use them anyway.

The usual choice is between cloud AI (capable, but the data leaves the device) and local AI (private, but limited and not available on every machine).

## The idea: use each half of the hybrid SDK for a different job

Most hybrid apps use the on-device model as a cheaper or offline copy of the cloud model. VeilPass gives the two sides **different jobs**:

| Step | Where it runs | Firebase AI Logic mode | Why |
|---|---|---|---|
| 1. Veil: find and replace PII | **On-device only** (Gemini Nano + local rules) | `InferenceMode.ONLY_ON_DEVICE` | Raw text must never leave the device, so this step has **no cloud fallback**. If Nano is unavailable, VeilPass uses deterministic local rules and asks the user to review. |
| 2. Do the task (summarize, reply, action items, translate, custom) | **Hybrid** | `PREFER_ON_DEVICE` for short text, `PREFER_IN_CLOUD` for long text (auto, or chosen by the user) | The model only ever sees placeholders, so it is safe to use the cloud when the job needs it. |
| 3. Unveil: restore real values | Local JavaScript | none | The token↔value vault lives only in the tab's memory. |

Every result is labelled with the SDK's `response.inferenceSource` (`on_device` or `in_cloud`), and a **privacy ledger** counts how many identifiers were veiled and how many real identifiers reached the cloud. The goal is to keep that last number at 0.

## Features

- **On-device veiling** with Gemini Nano (contextual PII such as names, addresses and organizations) on top of local pattern rules (emails, phones, payment cards, IBANs, national IDs, URLs).
- **Human in the loop**: edit the veiled text, or select anything the guard missed and click *Veil selection*.
- **Leak check** before sending: if a known real value is still in the text, VeilPass asks for confirmation first.
- **Hybrid task routing**: Auto, Prefer on-device, or Prefer cloud, with a live hint showing where the request will go.
- **Badge showing where each run happened**, with latency, read from `inferenceSource`.
- **Local unveiling**, with restored values highlighted so you can see what the AI never saw.
- **Shows the model's raw answer** (placeholders only) for transparency.
- **App Check** protects the Firebase AI Logic backend.

## How Firebase AI Logic is used

All AI calls are in [`src/firebase.js`](src/firebase.js), [`src/veil.js`](src/veil.js) and [`src/main.js`](src/main.js):

```js
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';

const ai = getAI(app, { backend: new GoogleAIBackend() });

// Privacy guard: on-device only, no cloud fallback by design
export const guardModel = getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE });

// Task models: hybrid, only ever receive redacted text
getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, inCloudParams: { model: CLOUD_MODEL } });
getGenerativeModel(ai, { mode: InferenceMode.PREFER_IN_CLOUD,  inCloudParams: { model: CLOUD_MODEL } });

// Where did it run?
const result = await model.generateContent(prompt);
result.response.inferenceSource; // 'on_device' | 'in_cloud'
```

Other Firebase products used: **App Check** (reCAPTCHA v3, with a debug token for testing) and **Firebase Hosting**.

## Run it locally

Requirements: Node 20+, a Firebase project, and Chrome (desktop) for on-device inference.

1. In the [Firebase console](https://console.firebase.google.com): create a project, open **AI Logic**, and enable the **Gemini Developer API**.
2. Add a **Web app** and copy its config.
3. **App Check**: register the web app with **reCAPTCHA v3** and copy the site key. For local testing, set `VITE_APPCHECK_DEBUG_TOKEN=true`, open the app, copy the debug token from the browser console, and add it in *App Check → Manage debug tokens*.
4. Configure and run:

   ```bash
   cp .env.example .env.local   # fill in the values
   npm install
   npm run dev
   ```

5. Open the printed URL in Chrome. The status pill at the top right shows whether Gemini Nano is ready.

### Enabling Gemini Nano in Chrome

If the status says the model is not available, check that your Chrome version supports the built-in Prompt API. If it is not on by default, enable `chrome://flags/#prompt-api-for-gemini-nano` and `chrome://flags/#optimization-guide-on-device-model`, then restart Chrome. The model downloads on first use. Without Nano, VeilPass still works: veiling uses local rules only, and tasks run in the cloud.

### Deploy

```bash
npm run build
npx firebase-tools deploy --only hosting
```

## Built during the submission period

Everything in this repository was written during the #BuildHybridAI 2026 submission period. It is a new project, not an update of an existing app. Third-party code: the Firebase JS SDK and Vite (build tool). AI coding assistance: Claude Code.

## Roadmap

- Chrome extension that veils text automatically before it is pasted into any chatbot
- Firestore-backed team policies (custom entity types, such as patient IDs or case numbers) delivered with Remote Config
- File input (PDF, DOCX) and streaming responses

## License

[Apache-2.0](LICENSE)
