import { Router, type IRouter } from "express";
import healthRouter from "./health";
import analyzeRouter from "./analyze";
import recordsRouter from "./records";
import catalogsRouter from "./catalogs";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/analyze", analyzeRouter);
router.use("/records", recordsRouter);
router.use("/catalogs", catalogsRouter);

export default router;
