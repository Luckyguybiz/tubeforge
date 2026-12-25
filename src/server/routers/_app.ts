import { router } from '../trpc';
import { userRouter } from './user';
import { projectRouter } from './project';
import { sceneRouter } from './scene';
import { youtubeRouter } from './youtube';
import { aiRouter } from './ai';
import { billingRouter } from './billing';
import { adminRouter } from './admin';
import { videoTaskRouter } from './videoTask';
import { teamRouter } from './team';
import { assetRouter } from './asset';
import { folderRouter } from './folder';
import { referralRouter } from './referral';
import { analyticsRouter } from './analytics';
import { vpnRouter } from './vpn';
import { apikeyRouter } from './apikey';
import { webhookRouter } from './webhook';
import { mediaRouter } from './media';
import { stockRouter } from './stock';
import { brandRouter } from './brand';
import { commentRouter } from './comment';
import { aiThumbnailsRouter } from './aiThumbnails';
import { keywordsRouter } from './keywords';
import { toolHistoryRouter } from './toolHistory';
import { contentPlannerRouter } from './contentPlanner';
import { notificationRouter } from './notification';
import { uploadJobsRouter } from './uploadJobs';
import { atlasRouter } from './atlas';
export const appRouter = router({
  user: userRouter,
  project: projectRouter,
  scene: sceneRouter,
  youtube: youtubeRouter,
  ai: aiRouter,
  billing: billingRouter,
  admin: adminRouter,
  videoTask: videoTaskRouter,
  team: teamRouter,
  asset: assetRouter,
  folder: folderRouter,
  referral: referralRouter,
  analytics: analyticsRouter,
  vpn: vpnRouter,
  apikey: apikeyRouter,
  webhook: webhookRouter,
  media: mediaRouter,
  stock: stockRouter,
  brand: brandRouter,
  comment: commentRouter,
  aiThumbnails: aiThumbnailsRouter,
  keywords: keywordsRouter,
  toolHistory: toolHistoryRouter,
  contentPlanner: contentPlannerRouter,
  notification: notificationRouter,
  uploadJobs: uploadJobsRouter,
  atlas: atlasRouter,
});

export type AppRouter = typeof appRouter;
