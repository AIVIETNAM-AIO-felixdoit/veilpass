<p align="center">
  <img src="docs/cover.jpg" alt="VeilPass: Ask the AI. Keep the names." width="820">
</p>

<h1 align="center">VeilPass</h1>

<p align="center">
  <b>Use cloud AI on sensitive text, while the private data stays on your device.</b>
</p>

<p align="center">
  <a href="https://veilpass-a51f3.web.app"><img src="https://img.shields.io/badge/Live_demo-veilpass--a51f3.web.app-e8541b?style=for-the-badge" alt="Live demo"></a>
  <a href="https://youtu.be/STsN9xofjxk"><img src="https://img.shields.io/badge/Demo_video-YouTube-cc0000?style=for-the-badge&logo=youtube&logoColor=white" alt="Demo video"></a>
  <a href="https://devpost.com/software/veilpass"><img src="https://img.shields.io/badge/Devpost-%23BuildHybridAI-003E54?style=for-the-badge&logo=devpost&logoColor=white" alt="Devpost submission"></a>
</p>
<p align="center">
  <img src="https://img.shields.io/badge/Firebase_AI_Logic-hybrid_inference-FFCA28?logo=firebase&logoColor=black" alt="Firebase AI Logic">
  <img src="https://img.shields.io/badge/Gemini_Nano-on--device-4285F4?logo=googlegemini&logoColor=white" alt="Gemini Nano">
  <img src="https://img.shields.io/badge/App_Check-enforced-34A853" alt="App Check">
  <img src="https://img.shields.io/badge/platform-Web_(Chrome)-1a73e8?logo=googlechrome&logoColor=white" alt="Web (Chrome)">
  <img src="https://img.shields.io/badge/license-Apache_2.0-blue" alt="License">
  <img src="https://img.shields.io/badge/%23BuildHybridAI-2026-141414" alt="#BuildHybridAI 2026">
</p>

VeilPass is a web app built on **Firebase AI Logic hybrid inference**. Gemini Nano runs **on-device** as a privacy guard: it replaces names, addresses, emails, phone numbers, card numbers and IDs with placeholders like `[PERSON_1]`. Only the veiled text is ever sent to an AI model. When the answer comes back, VeilPass puts the real values back **locally**.

<p align="center">
  <img src="docs/demo.gif" alt="Cloud run: the model only sees placeholders, real values are restored locally" width="820">
  <br><sub>A cloud run in real time: Gemini answers about <code>[PERSON_2]</code> and <code>[CARD_1]</code>, and VeilPass restores the real values in the browser.</sub>
</p>

> **Try it:** https://veilpass-a51f3.web.app. Open it in desktop Chrome with Gemini Nano for the on-device path. No login needed.
>
> Submission for **#BuildHybridAI 2026** ([Devpost project page](https://devpost.com/software/veilpass)). Platform: **Web (Chrome)**.

---

## Screenshots

| 1 · Veiled on-device by Gemini Nano | 2 · Reply written on-device, unveiled locally |
|---|---|
| ![Veiled by Gemini Nano](docs/screen1.jpg) | ![Ran on-device](docs/screen2.jpg) |
| **3 · Cloud run: the model only saw placeholders** | **4 · Privacy ledger: 0 real identifiers sent** |
| ![Ran in cloud](docs/screen3.jpg) | ![Privacy ledger](docs/screen4.jpg) |

## Architecture

VeilPass splits every request into a **strictly local stage** and a **hybrid stage**. Both stages use the same Firebase AI Logic SDK, but in different inference modes.

```mermaid
flowchart LR
  subgraph DEVICE["🔒 User's device (Chrome tab)"]
    direction TB
    IN["Raw text<br/>(email, ticket, contract)"] --> RULES["Local rules<br/>emails · phones · cards · IBAN · IDs · URLs"]
    RULES --> GUARD["Privacy guard<br/>Gemini Nano<br/>ONLY_ON_DEVICE"]
    GUARD -- "entities as JSON<br/>(names · addresses · orgs)" --> REPLACE["Deterministic replace<br/>Linh Tran → [PERSON_1]"]
    REPLACE <--> VAULT[("Vault<br/>token ↔ value<br/>in-memory only")]
    REPLACE --> REVIEW["Human review<br/>edit · Veil selection · leak check"]
    REVIEW --> ROUTER{"Router<br/>Auto / user choice"}
    ROUTER -- "short text<br/>PREFER_ON_DEVICE" --> NANO["Gemini Nano<br/>task model"]
    UNVEIL["Unveil<br/>[PERSON_1] → Linh Tran"] --> OUT["Final answer<br/>restored values highlighted"]
    VAULT -.-> UNVEIL
    NANO --> UNVEIL
  end

  subgraph CLOUD["☁️ Cloud (placeholders only)"]
    direction TB
    PROXY["Firebase AI Logic proxy<br/>+ App Check (enforced)"] --> GEM["Gemini API<br/>gemini-3.5-flash-lite"]
  end

  ROUTER -- "long text<br/>PREFER_IN_CLOUD" --> PROXY
  GEM --> UNVEIL

  classDef local fill:#0f2a1a,stroke:#3fb950,color:#e6edf3
  classDef cloud fill:#0f1e33,stroke:#58a6ff,color:#e6edf3
  class IN,RULES,GUARD,REPLACE,VAULT,REVIEW,ROUTER,NANO,UNVEIL,OUT local
  class PROXY,GEM cloud
```

### One request, end to end

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant UI as VeilPass UI
  participant R as Local rules
  participant G as Gemini Nano (guard)<br/>ONLY_ON_DEVICE
  participant V as Vault (memory)
  participant T as Task model<br/>hybrid
  participant C as Firebase AI Logic → Gemini

  U->>UI: Paste text, click "Veil on-device"
  UI->>R: Regex pass
  R->>V: [EMAIL_1], [CARD_1], [PHONE_1] …
  UI->>G: List names, addresses, orgs as JSON
  G-->>UI: JSON entities, e.g. Linh Tran = PERSON
  UI->>V: [PERSON_1], [ADDRESS_1], [ORG_1] …
  UI-->>U: Veiled text for review (editable)
  U->>UI: Pick task + routing, click "Send"
  UI->>UI: Leak check, no vault value left in text
  alt short text / Prefer on-device
    UI->>T: veiled prompt (PREFER_ON_DEVICE)
    T-->>UI: answer with placeholders · inferenceSource = on_device
  else long text / Prefer cloud
    UI->>C: veiled prompt + App Check token (PREFER_IN_CLOUD)
    C-->>UI: answer with placeholders · inferenceSource = in_cloud
  end
  UI->>V: resolve placeholders
  UI-->>U: Final answer with real values (highlighted) + badge + ledger
```

### What can leave the device

| Data | Leaves the device? | Where it lives |
|---|---|---|
| Raw pasted text | **Never** | Textarea in the tab |
| Real values (names, cards, phones…) | **Never** | In-memory vault, discarded on reload |
| Entity detection (guard step) | **Never**: `ONLY_ON_DEVICE`, no cloud fallback | Gemini Nano in Chrome |
| Veiled text with placeholders | Only if the task is routed to the cloud | Firebase AI Logic → Gemini |
| Model answer | Comes back with placeholders only | Unveiled locally |

### Inference modes

| Step | SDK call | Mode | If Gemini Nano is unavailable |
|---|---|---|---|
| Veil (guard) | `guardModel.generateContent()` | `InferenceMode.ONLY_ON_DEVICE` | Falls back to **local rules only** (never cloud) and asks the user to review |
| Task, short text | `taskModels.prefer_on_device` | `InferenceMode.PREFER_ON_DEVICE` | SDK falls back to cloud (text is already veiled) |
| Task, long text | `taskModels.prefer_in_cloud` | `InferenceMode.PREFER_IN_CLOUD` | n/a |
| Where did it run? | `response.inferenceSource` | `on_device` / `in_cloud` | Shown as a badge + counted in the ledger |

### Code map

| File | Responsibility |
|---|---|
| [`src/firebase.js`](src/firebase.js) | Firebase init, **App Check**, `getAI()` with `GoogleAIBackend`, the guard model and the two hybrid task models |
| [`src/veil.js`](src/veil.js) | Local rules, Gemini Nano guard (JSON detection + timeout), deterministic replace, vault, `unveil()` |
| [`src/main.js`](src/main.js) | 4-step UI, routing (Auto threshold 1,200 chars), leak check, `inferenceSource` badge, privacy ledger |

<p align="center"><img src="docs/architecture.jpg" alt="One hybrid SDK, two different jobs" width="820"></p>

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
