import { Router, type IRouter } from "express";
import healthRouter from "./health";
import agentsRouter from "./agents";
import eventsRouter from "./events";
import feedRouter from "./feed";
import engineRouter from "./engine";

const router: IRouter = Router();

router.use(healthRouter);
router.use(agentsRouter);
router.use(eventsRouter);
router.use(feedRouter);
router.use(engineRouter);

export default router;
