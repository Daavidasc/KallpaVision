import { Router, type Request, type Response } from "express";
import { saveAnalysisRecord, type PatientData } from "../lib/records";

const router = Router();

const MEDICAL_PROMPT = `Eres un asistente médico especializado en el cribado de anemia mediante el examen de la conjuntiva palpebral (la superficie interna del párpado inferior).

CONTEXTO MÉDICO:
- La palidez conjuntival es un signo clínico confiable de anemia
- Conjuntiva NORMAL: color rosa vivo a rojo intenso, con buena vascularización visible
- Anemia LEVE: rosa más claro, vascularización reducida
- Anemia MODERADA/SEVERA: pálida, blancuzca o rosa muy claro (casi blanca)

TAREA:
1. Determina si la conjuntiva (párpado inferior interno) está claramente visible en la imagen
2. Si está visible, localiza la región exacta de la conjuntiva en la imagen con un bounding box
3. Describe el color exacto observado (ej: "blanco-rosado pálido", "rosa normal vibrante", "rojo intenso")
4. Estima el color dominante como valor hexadecimal (ej: "#E57373" para rosa pálido, "#F44336" para rojo normal)
5. Evalúa la probabilidad de anemia basándote en la palidez conjuntival
6. Estima la confianza (0-100) basándote en la calidad de la imagen
7. Proporciona una breve recomendación en español

BOUNDING BOX:
- Usa coordenadas normalizadas de 0 a 1000
- yMin, xMin = esquina superior izquierda de la conjuntiva
- yMax, xMax = esquina inferior derecha de la conjuntiva
- Si la conjuntiva NO está visible, pon boundingBox en null

IMPORTANTE:
- Solo evalúa anemia a partir de la palidez conjuntival
- Si la imagen NO muestra la conjuntiva, establece conjunctivaDetected en false y boundingBox en null
- Sé conservador: en caso de duda, recomienda evaluación médica profesional

Responde ÚNICAMENTE con JSON válido en este formato exacto (sin markdown, sin texto adicional):
{
  "conjunctivaDetected": true,
  "boundingBox": { "yMin": 250, "xMin": 150, "yMax": 700, "xMax": 850 },
  "colorDescription": "descripción del color observado en la conjuntiva",
  "dominantHex": "#E57373",
  "hasAnemia": true,
  "confidence": 75,
  "recommendation": "recomendación breve en español"
}`;

type BoundingBox = {
  yMin: number;
  xMin: number;
  yMax: number;
  xMax: number;
};

type AnalyzeResult = {
  recordId?: string;
  conjunctivaDetected: boolean;
  colorDescription: string;
  hasAnemia: boolean | null;
  confidence: number;
  recommendation: string;
  boundingBox: BoundingBox | null;
  dominantHex: string | null;
};

router.post("/", async (req: Request, res: Response) => {
  const { patient, image, mimeType = "image/jpeg" } = req.body as {
    patient?: Partial<PatientData>;
    image?: string;
    mimeType?: string;
  };

  const patientValidation = validatePatient(patient);
  if (!patientValidation.ok) {
    res.status(400).json({ error: patientValidation.error });
    return;
  }

  if (!image) {
    res.status(400).json({ error: "Se requiere la imagen en formato base64" });
    return;
  }

  try {
    if (process.env["MOCK_ANALYSIS"] === "true") {
      const result: AnalyzeResult = {
        conjunctivaDetected: true,
        boundingBox: { yMin: 320, xMin: 260, yMax: 610, xMax: 760 },
        colorDescription: "Rosa palido de demostracion",
        dominantHex: "#E9A5A5",
        hasAnemia: true,
        confidence: 78,
        recommendation:
          "Resultado demo guardado correctamente. Para un analisis real, configura GEMINI_API_KEY en la VM.",
      };

      const record = await saveAnalysisRecord({
        patient: patientValidation.patient,
        mimeType,
        result,
        imageBase64: image,
      });

      res.json({ ...result, recordId: record.id });
      return;
    }

    const apiKey = process.env["GEMINI_API_KEY"];
    if (!apiKey) {
      res.status(500).json({ error: "GEMINI_API_KEY no configurada" });
      return;
    }

    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: image,
                  },
                },
                { text: MEDICAL_PROMPT },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 4096,
          },
        }),
      },
    );

    if (!geminiResponse.ok) {
      const errText = await geminiResponse.text();
      req.log.error({ status: geminiResponse.status, body: errText }, "Gemini API error");
      res.status(500).json({ error: "Error al comunicarse con el servicio de IA" });
      return;
    }

    const geminiData = (await geminiResponse.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!rawText) {
      req.log.error({ geminiData }, "No text in Gemini response");
      res.status(500).json({ error: "Respuesta vacía del servicio de IA" });
      return;
    }

    let result: AnalyzeResult;

    try {
      result = JSON.parse(rawText) as AnalyzeResult;
    } catch {
      const match = rawText.match(/\{[\s\S]*\}/);
      if (!match) {
        req.log.error({ rawText }, "Could not parse Gemini response as JSON");
        res.status(500).json({ error: "No se pudo interpretar la respuesta de la IA" });
        return;
      }
      result = JSON.parse(match[0]) as AnalyzeResult;
    }

    // Validate bounding box values are within 0-1000
    if (result.boundingBox) {
      const bb = result.boundingBox;
      if (
        bb.yMin < 0 || bb.xMin < 0 ||
        bb.yMax > 1000 || bb.xMax > 1000 ||
        bb.yMin >= bb.yMax || bb.xMin >= bb.xMax
      ) {
        result.boundingBox = null;
      }
    }

    const record = await saveAnalysisRecord({
      patient: patientValidation.patient,
      mimeType,
      result,
      imageBase64: image,
    });

    res.json({ ...result, recordId: record.id });
  } catch (err) {
    req.log.error({ err }, "Error analyzing conjunctiva");
    res.status(500).json({ error: "Error interno al procesar la imagen" });
  }
});

function validatePatient(patient: Partial<PatientData> | undefined):
  | { ok: true; patient: PatientData }
  | { ok: false; error: string } {
  if (!patient) {
    return { ok: false, error: "Se requieren los datos del paciente" };
  }

  const dni = String(patient.dni ?? "").trim();
  const fullName = String(patient.fullName ?? "").trim();
  const age = Number(patient.age);
  const sex = patient.sex;
  const postaId = Number(patient.postaId);
  const medicoId = Number(patient.medicoId);

  if (dni.length < 8) {
    return { ok: false, error: "DNI invalido" };
  }

  if (fullName.length < 3) {
    return { ok: false, error: "Nombre del paciente invalido" };
  }

  if (!Number.isInteger(age) || age < 0 || age > 120) {
    return { ok: false, error: "Edad invalida" };
  }

  if (sex !== "F" && sex !== "M" && sex !== "O") {
    return { ok: false, error: "Sexo invalido" };
  }

  if (!Number.isInteger(postaId) || postaId <= 0) {
    return { ok: false, error: "Posta invalida" };
  }

  if (!Number.isInteger(medicoId) || medicoId <= 0) {
    return { ok: false, error: "Medico invalido" };
  }

  return {
    ok: true,
    patient: {
      dni,
      fullName,
      age,
      sex,
      postaId,
      medicoId,
    },
  };
}

export default router;
