import { http } from './http.js';
import { Upload as TusUpload } from 'tus-js-client';

export const TUS_UPLOAD_ENDPOINT = '/api/deep-dive/uploads';

export function listAssets(date) {
  return http.get(`/deep-dive/${date}/assets`).then((res) => res.data.assets);
}

export function getAsset(date, assetId) {
  return http.get(`/deep-dive/${date}/assets/${assetId}`).then((res) => res.data.asset);
}

export function deleteAsset(date, assetId) {
  return http.delete(`/deep-dive/${date}/assets/${assetId}`).then((res) => res.data);
}

export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
export const VIDEO_EXTENSIONS = ['mp4', 'webm', 'm4v', 'mov'];
export const MEDIA_ACCEPT = [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS].map((e) => `.${e}`).join(',');

// 'IMAGE' | 'VIDEO' | null — the Deep Dive asset type for an image/video file.
export function mediaAssetTypeOf(file) {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (IMAGE_EXTENSIONS.includes(ext)) return 'IMAGE';
  if (VIDEO_EXTENSIONS.includes(ext)) return 'VIDEO';
  return null;
}

// Reads the finished asset's URL from the upload-completing response: JSON
// body first, Upload-Asset-Url header as fallback (see deepDive.tus.js).
function assetUrlFrom(response) {
  try {
    const url = JSON.parse(response?.getBody() || '{}').asset?.url;
    if (url) return url;
  } catch {
    // not JSON — fall through to the header
  }
  return response?.getHeader('Upload-Asset-Url') || null;
}

// Uploads one image/video into that meeting's Deep Dive asset list and
// resolves with its absolute URL (absolute so the link keeps working once the
// Markdown is exported, same as Deep Dive's "copy link").
export function uploadDeepDiveMedia(file, meetingDate, onProgress) {
  const assetType = mediaAssetTypeOf(file);
  if (!assetType) return Promise.reject(new Error('不支援的檔案類型'));
  return new Promise((resolve, reject) => {
    const upload = new TusUpload(file, {
      endpoint: TUS_UPLOAD_ENDPOINT,
      chunkSize: 5 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000],
      // The URL only comes back on the request that completes the upload,
      // so resuming an already-finished upload would never deliver it.
      storeFingerprintForResuming: false,
      metadata: {
        filename: file.name,
        filetype: file.type || 'application/octet-stream',
        meetingDate,
        assetType,
      },
      onProgress(sent, total) {
        onProgress?.(total > 0 ? Math.round((sent / total) * 100) : 0);
      },
      onSuccess({ lastResponse }) {
        const url = assetUrlFrom(lastResponse);
        if (url) resolve(window.location.origin + url);
        else reject(new Error('伺服器未回傳檔案網址'));
      },
      onError: reject,
    });
    upload.start();
  });
}
