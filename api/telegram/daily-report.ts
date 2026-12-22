import {
  handleTelegramDailyReportRequest,
  type ServerRequestLike,
  type ServerResponseLike,
} from '../../src/server/backend.ts';

export default async function handler(
  req: ServerRequestLike,
  res: ServerResponseLike
): Promise<void> {
  await handleTelegramDailyReportRequest(req, res);
}
