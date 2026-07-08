# Despliegue AnemiaCheck

## 1. Subir a GitHub

```powershell
cd C:\Users\dserr\Downloads\AnemiaCheck
git init
git add .
git commit -m "Deploy AnemiaCheck web and API"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/anemia-check.git
git push -u origin main
```

## 2. Backend en Railway

Crear un proyecto en Railway desde el repositorio de GitHub.

Railway usara el archivo `railway.json`. Variables importantes:

```text
NODE_ENV=production
KALLPAVISION_API_URL=http://68.211.73.197/kallpavision-api.php
KALLPAVISION_SYNC=true
MOCK_ANALYSIS=false
GEMINI_API_KEY=tu_clave_de_gemini
```

Cuando Railway termine, la API quedara en una URL parecida a:

```text
https://anemia-check-api-production.up.railway.app/api
```

Probar:

```text
https://anemia-check-api-production.up.railway.app/api/healthz
https://anemia-check-api-production.up.railway.app/api/catalogs
```

## 3. Frontend en Vercel

Crear un proyecto en Vercel desde el mismo repositorio.

Vercel usara `vercel.json`.

Agregar esta variable de entorno:

```text
EXPO_PUBLIC_API_URL=https://anemia-check-api-production.up.railway.app/api
```

Despues desplegar. La app web quedara en una URL como:

```text
https://anemia-check.vercel.app
```

## 4. Dashboard de visualizacion

El dashboard principal sigue en la VM:

```text
http://68.211.73.197/index.php
```

Flujo final:

```text
Telefono -> Vercel app web -> Render API -> VM PHP -> MySQL -> Dashboard VM
```
