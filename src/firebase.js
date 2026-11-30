// Firebase + Firebase AI Logic (hybrid inference) setup.
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

export const CLOUD_MODEL = env.VITE_CLOUD_MODEL || 'gemini-3.5-flash-lite';

const app = initializeApp(firebaseConfig);

// App Check is required by Firebase AI Logic. A debug token is accepted for judging.
if (env.VITE_APPCHECK_DEBUG_TOKEN) {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = env.VITE_APPCHECK_DEBUG_TOKEN === 'true' ? true : env.VITE_APPCHECK_DEBUG_TOKEN;
}
if (env.VITE_RECAPTCHA_SITE_KEY || env.VITE_APPCHECK_DEBUG_TOKEN) {
  // In debug mode the token comes from the debug token, so the site key may be a placeholder.
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_SITE_KEY || 'debug-mode-placeholder'),
    isTokenAutoRefreshEnabled: true,
  });
} else {
  console.warn('[VeilPass] App Check not configured: set VITE_RECAPTCHA_SITE_KEY or VITE_APPCHECK_DEBUG_TOKEN.');
}

const ai = getAI(app, { backend: new GoogleAIBackend() });

/**
 * The privacy guard. It MUST run on-device: raw, un-redacted text is never
 * allowed to reach the cloud, so there is deliberately no cloud fallback here.
 */
const EN = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

export const guardModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams: {
    createOptions: { temperature: 0.1, topK: 1, ...EN },
  },
});

/**
 * The task models only ever receive redacted text, so they can use the
 * hybrid SDK freely: on-device when possible, cloud for long/heavy jobs.
 */
const cloudParams = { model: CLOUD_MODEL };
export const taskModels = {
  [InferenceMode.PREFER_ON_DEVICE]: getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_ON_DEVICE,
    inCloudParams: cloudParams,
    onDeviceParams: { createOptions: { ...EN } },
  }),
  [InferenceMode.PREFER_IN_CLOUD]: getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_IN_CLOUD,
    inCloudParams: cloudParams,
    onDeviceParams: { createOptions: { ...EN } },
  }),
};

export { InferenceMode };

/** Reports Chrome's built-in Gemini Nano status (Prompt API). */
export async function onDeviceStatus() {
  try {
    if (!('LanguageModel' in self)) return 'unsupported';
    return await self.LanguageModel.availability(EN);
  } catch {
    return 'unsupported';
  }
}
