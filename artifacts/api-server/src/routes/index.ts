import { Router, type IRouter } from "express";
import cobaltRouter from "./cobalt";
import healthRouter from "./health";

const router: IRouter = Router();

router.use(healthRouter);
router.use(cobaltRouter);

export default router;
