# AnemiaCheck en VM

## API

```powershell
pnpm install
pnpm --filter @workspace/api-server run build
$env:PORT="5000"
$env:GEMINI_API_KEY="tu_api_key"
$env:DATA_DIR="./data"
$env:KALLPAVISION_API_URL="http://68.211.73.197/kallpavision-api.php"
$env:KALLPAVISION_DEFAULT_POSTA_ID="1"
$env:KALLPAVISION_DEFAULT_MEDICO_ID="1"
pnpm --filter @workspace/api-server run start
```

La API queda en:

```text
http://IP_DE_LA_VM:5000/api
```

Los registros se guardan en:

```text
artifacts/api-server/data/anemia-records.jsonl
```

Ademas, cada analisis completado se sincroniza con el dashboard web de KallpaVision:

```text
http://68.211.73.197/index.php
```

Flujo de registro:

```text
App movil -> API Node /api/analyze -> Gemini/mock -> API PHP KallpaVision -> MySQL + uploads
```

Variables de sincronizacion:

```text
KALLPAVISION_API_URL=http://68.211.73.197/kallpavision-api.php
KALLPAVISION_DEFAULT_POSTA_ID=1
KALLPAVISION_DEFAULT_MEDICO_ID=1
KALLPAVISION_SYNC=true
```

Para desactivar temporalmente el envio al dashboard web:

```text
KALLPAVISION_SYNC=false
```

## App movil

Configura:

```text
EXPO_PUBLIC_API_URL=http://IP_DE_LA_VM:5000/api
```

Luego corre Expo desde `artifacts/mobile`.

## Endpoints

```text
GET  /api/healthz
POST /api/analyze
GET  /api/records
```
