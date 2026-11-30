import { Server } from '@tus/server';
import { FileStore } from '@tus/file-store';
import { env } from '../../config/env.js';
import { assertValidDate, deepDiveUploadStagingDir } from '../../storage/fsStore.js';
import { assertAssetType, createAssetRecord, toPublicAsset } from './deepDive.service.js';

const TUS_PATH = '/api/deep-dive/uploads';
const ASSET_URL_HEADER = 'Upload-Asset-Url';

// Rejects an upload before any bytes are accepted if its metadata is
// missing/invalid, per @tus/server's documented "throw to reject" contract
// (onUploadCreate/onUploadFinish expect a thrown { status_code, body }, not
// a returned error).
function rejectWith(err) {
  throw { status_code: err.status || 400, body: err.publicMessage || err.message || 'Invalid upload' };
}

export function createDeepDiveTusServer() {
  return new Server({
    path: TUS_PATH,
    datastore: new FileStore({ directory: deepDiveUploadStagingDir() }),
    maxSize: env.DEEP_DIVE_MAX_UPLOAD_MB * 1024 * 1024,
    async onUploadCreate(req, upload) {
      const meta = upload.metadata || {};
      try {
        assertValidDate(meta.meetingDate);
        assertAssetType(meta.assetType);
      } catch (err) {
        rejectWith(err);
      }
      return {};
    },
    // Callers that need the new asset right away (e.g. the personal-report
    // editor inserting ![title](url) at the caret) read it from this response.
    // Sent both as a JSON body (200) and as an exposed header, since a custom
    // header is invisible to browser JS unless listed in Expose-Headers.
    exposedHeaders: [ASSET_URL_HEADER],
    async onUploadFinish(req, upload) {
      const meta = upload.metadata || {};
      try {
        const row = await createAssetRecord({
          meetingDate: meta.meetingDate,
          assetType: meta.assetType,
          originalName: meta.filename || upload.id,
          mimeType: meta.filetype || null,
          sizeBytes: upload.size ?? null,
          stagedFilePath: upload.storage?.path,
        });
        const asset = toPublicAsset(row);
        return {
          status_code: 200,
          headers: { 'Content-Type': 'application/json', [ASSET_URL_HEADER]: asset.url },
          body: JSON.stringify({ asset }),
        };
      } catch (err) {
        rejectWith(err);
      }
      return {};
    },
  });
}
