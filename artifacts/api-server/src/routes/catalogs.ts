import { Router, type Request, type Response } from "express";

const router = Router();

const kallpaApiUrl =
  process.env["KALLPAVISION_API_URL"] ?? "http://68.211.73.197/kallpavision-api.php";

router.get("/", async (_req: Request, res: Response) => {
  try {
    const [postas, medicos] = await Promise.all([
      fetchResource("postas_medicas"),
      fetchResource("medicos"),
    ]);

    res.json({ postas, medicos });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "No se pudieron cargar catalogos",
    });
  }
});

async function fetchResource(resource: string) {
  const response = await fetch(`${kallpaApiUrl}?resource=${resource}`);

  if (!response.ok) {
    throw new Error(`No se pudo consultar ${resource} en KallpaVision`);
  }

  const payload = (await response.json()) as { data?: unknown[] };
  return payload.data ?? [];
}

export default router;
