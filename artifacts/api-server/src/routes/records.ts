import { Router, type Request, type Response } from "express";
import { listAnalysisRecords } from "../lib/records";

const router = Router();

router.get("/", async (_req: Request, res: Response) => {
  const records = await listAnalysisRecords();
  res.json({ records });
});

export default router;
