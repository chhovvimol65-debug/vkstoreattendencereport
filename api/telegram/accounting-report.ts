import {
  handleTelegramAccountingReportRequest,
  type ServerRequestLike,
  type ServerResponseLike,
} from '../../src/server/backend.ts';

export default async function handler(
  req: ServerRequestLike,
  res: ServerResponseLike
): Promise<void> {
  await handleTelegramAccountingReportRequest(req, res);
}
