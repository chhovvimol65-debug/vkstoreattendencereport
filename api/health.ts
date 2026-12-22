import {
  handleHealthRequest,
  type ServerRequestLike,
  type ServerResponseLike,
} from '../src/server/backend.ts';

export default function handler(req: ServerRequestLike, res: ServerResponseLike): void {
  handleHealthRequest(req, res);
}
