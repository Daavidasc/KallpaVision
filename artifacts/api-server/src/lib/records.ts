import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type PatientData = {
  dni: string;
  fullName: string;
  age: number;
  sex: "F" | "M" | "O";
  postaId: number;
  medicoId: number;
};

export type AnalysisResult = {
  conjunctivaDetected: boolean;
  colorDescription: string;
  hasAnemia: boolean | null;
  confidence: number;
  recommendation: string;
  boundingBox: {
    yMin: number;
    xMin: number;
    yMax: number;
    xMax: number;
  } | null;
  dominantHex: string | null;
};

export type AnalysisRecord = {
  id: string;
  createdAt: string;
  patient: PatientData;
  image: {
    mimeType: string;
  };
  result: AnalysisResult;
  vmSync?: {
    patientId: number;
    screeningId: number;
    imageUrl?: string;
  };
};

const dataDir = process.env["DATA_DIR"] ?? path.resolve(process.cwd(), "data");
const recordsPath = process.env["RECORDS_FILE"] ?? path.join(dataDir, "anemia-records.jsonl");
const kallpaApiUrl =
  process.env["KALLPAVISION_API_URL"] ?? "http://68.211.73.197/kallpavision-api.php";
const defaultPostaId = Number(process.env["KALLPAVISION_DEFAULT_POSTA_ID"] ?? "1");
const defaultMedicoId = Number(process.env["KALLPAVISION_DEFAULT_MEDICO_ID"] ?? "1");

export async function saveAnalysisRecord(input: {
  patient: PatientData;
  mimeType: string;
  result: AnalysisResult;
  imageBase64?: string;
}) {
  await mkdir(path.dirname(recordsPath), { recursive: true });

  const vmSync =
    process.env["KALLPAVISION_SYNC"] === "false"
      ? undefined
      : await publishToKallpaVision(input);

  const record: AnalysisRecord = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    patient: input.patient,
    image: {
      mimeType: input.mimeType,
    },
    result: input.result,
    ...(vmSync ? { vmSync } : {}),
  };

  await appendFile(recordsPath, `${JSON.stringify(record)}\n`, "utf8");
  return record;
}

async function publishToKallpaVision(input: {
  patient: PatientData;
  mimeType: string;
  result: AnalysisResult;
  imageBase64?: string;
}) {
  if (!Number.isInteger(defaultPostaId) || defaultPostaId <= 0) {
    throw new Error("KALLPAVISION_DEFAULT_POSTA_ID invalido");
  }

  if (!Number.isInteger(defaultMedicoId) || defaultMedicoId <= 0) {
    throw new Error("KALLPAVISION_DEFAULT_MEDICO_ID invalido");
  }

  const patientId = await upsertPatient(input.patient);
  const screeningId = await createScreening({
    patientId,
    postaId: input.patient.postaId,
    medicoId: input.patient.medicoId,
    result: input.result,
  });
  const imageUrl = input.imageBase64
    ? await uploadScreeningImage({
        screeningId,
        imageBase64: input.imageBase64,
        mimeType: input.mimeType,
      })
    : undefined;

  return {
    patientId,
    screeningId,
    ...(imageUrl ? { imageUrl } : {}),
  };
}

async function upsertPatient(patient: PatientData) {
  const existing = await findPatientByDni(patient.dni);
  if (existing) return existing.id_paciente;

  const response = await fetch(`${kallpaApiUrl}?resource=pacientes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nombre: patient.fullName,
      dni: patient.dni.slice(0, 8),
      edad: patient.age,
      genero: mapSex(patient.sex),
    }),
  });

  if (response.ok) {
    const payload = (await response.json()) as { id?: string | number };
    const id = Number(payload.id);
    if (Number.isInteger(id) && id > 0) return id;
  }

  const afterInsert = await findPatientByDni(patient.dni);
  if (afterInsert) return afterInsert.id_paciente;

  const body = await safeText(response);
  throw new Error(`No se pudo registrar paciente en KallpaVision: ${body}`);
}

async function findPatientByDni(dni: string) {
  const response = await fetch(`${kallpaApiUrl}?resource=pacientes`);

  if (!response.ok) {
    throw new Error(`No se pudo consultar pacientes en KallpaVision: ${await safeText(response)}`);
  }

  const payload = (await response.json()) as {
    data?: Array<{ id_paciente?: number | string; dni?: string }>;
  };
  const normalizedDni = dni.slice(0, 8);
  const patient = payload.data?.find((item) => String(item.dni) === normalizedDni);
  const id = Number(patient?.id_paciente);

  if (!patient || !Number.isInteger(id) || id <= 0) return null;

  return {
    id_paciente: id,
  };
}

async function createScreening(input: {
  patientId: number;
  postaId: number;
  medicoId: number;
  result: AnalysisResult;
}) {
  const response = await fetch(`${kallpaApiUrl}?resource=tamizajes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id_posta: input.postaId || defaultPostaId,
      id_paciente: input.patientId,
      id_medico: input.medicoId || defaultMedicoId,
      temperatura_detectada: estimateHemoglobin(input.result),
      resultado_fiebre: input.result.hasAnemia === true ? 1 : 0,
    }),
  });

  if (!response.ok) {
    throw new Error(`No se pudo crear evaluacion en KallpaVision: ${await safeText(response)}`);
  }

  const payload = (await response.json()) as { id?: string | number };
  const id = Number(payload.id);

  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("KallpaVision no devolvio un id_tamizaje valido");
  }

  return id;
}

async function uploadScreeningImage(input: {
  screeningId: number;
  imageBase64: string;
  mimeType: string;
}) {
  const extension = mimeTypeToExtension(input.mimeType);
  const bytes = Buffer.from(input.imageBase64, "base64");
  const formData = new FormData();
  const blob = new Blob([bytes], { type: input.mimeType });

  formData.append("imagen", blob, `anemia_${input.screeningId}.${extension}`);

  const response = await fetch(
    `${kallpaApiUrl}?resource=imagen&id_tamizaje=${input.screeningId}`,
    {
      method: "POST",
      body: formData,
    },
  );

  if (!response.ok) {
    throw new Error(`No se pudo subir imagen a KallpaVision: ${await safeText(response)}`);
  }

  const payload = (await response.json()) as { url_acceso?: string };
  return payload.url_acceso;
}

function estimateHemoglobin(result: AnalysisResult) {
  if (result.hasAnemia === true) {
    return result.confidence >= 75 ? 9.8 : 10.6;
  }

  if (result.hasAnemia === false) {
    return result.confidence >= 70 ? 12.8 : 11.9;
  }

  return 11.5;
}

function mapSex(sex: PatientData["sex"]) {
  if (sex === "F") return "Femenino";
  if (sex === "M") return "Masculino";
  return "Otro";
}

function mimeTypeToExtension(mimeType: string) {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

async function safeText(response: Response) {
  try {
    return await response.text();
  } catch {
    return `${response.status} ${response.statusText}`;
  }
}

export async function listAnalysisRecords() {
  try {
    const raw = await readFile(recordsPath, "utf8");
    return raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as AnalysisRecord)
      .reverse();
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "ENOENT") {
      return [];
    }

    throw err;
  }
}
