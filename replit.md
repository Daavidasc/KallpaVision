# AnemiaCheck

App móvil para la detección de posibles signos de anemia mediante el análisis del color de la conjuntiva ocular (párpado inferior interno).

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- Mobile: Expo (React Native) with Expo Router
- AI: Google Gemini 2.5 Flash Vision (via GEMINI_API_KEY)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — API contract source of truth
- `artifacts/api-server/src/routes/analyze.ts` — Gemini Vision analysis endpoint
- `artifacts/mobile/app/(tabs)/index.tsx` — Home screen (camera capture flow)
- `artifacts/mobile/app/result.tsx` — Analysis result screen
- `artifacts/mobile/store/imageStore.ts` — In-memory image store (base64 + URI)
- `artifacts/mobile/constants/colors.ts` — Design tokens (medical blue palette)

## Architecture decisions

- **Frontend-only AI call path**: The Expo app calls `POST /api/analyze` on the Express server, which calls Gemini Vision API server-side. API key stays on the server.
- **In-memory image store**: `imageStore.ts` holds the current base64 image between Home and Result screens. Simple module-level singleton works for single-user mobile flow.
- **Persistent VM records**: The API stores each completed screening as JSONL in `DATA_DIR/anemia-records.jsonl`.
- **Gemini 2.5 Flash**: Used for vision analysis with a detailed medical prompt in Spanish instructing color assessment of palpebral conjunctiva.
- **20MB body limit** on Express to handle base64-encoded images.

## Product

AnemiaCheck lets users take a photo of their lower eyelid conjunctiva using the device camera. The image is analyzed by Google Gemini Vision AI which:
1. Detects whether the conjunctiva is visible
2. Describes the color (pale/normal/vibrant)
3. Estimates anemia probability based on conjunctival pallor
4. Returns a confidence score and recommendation in Spanish

**Disclaimer**: The app clearly states this is an orientation tool, not a medical diagnosis.

## User preferences

- App language: Spanish
- Medical disclaimer always visible
- Register patient data before taking/selecting the photo and persist each completed analysis in the VM

## Gotchas

- `GEMINI_API_KEY` must be set as a Replit secret
- `EXPO_PUBLIC_API_URL` should point the Expo app to the VM API, for example `http://IP_DE_LA_VM:5000/api`
- Express body limit is 20MB to support base64 images
- Mobile app uses direct `fetch` (not generated hooks) for `/api/analyze` since it's not a standard CRUD endpoint
- `@workspace/api-client-react` should NOT be imported in `app/_layout.tsx` — Metro can't resolve it and it's not needed (we use direct fetch)
- Image store is in-memory: navigating away from result screen clears it automatically on "Analizar Otra"

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
