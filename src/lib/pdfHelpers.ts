import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from './firebase';

export const MAX_PDF_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

export type UploadFolder = 'books' | 'notes' | 'lessons';

export interface UploadResult {
  url: string;
  fileName: string;
  storagePath: string;
  sizeBytes: number;
}

/**
 * Checks whether a URL looks like a PDF or a Google Drive / Dropbox document link.
 */
export function isPdfLikeUrl(url?: string | null, attachmentName?: string | null): boolean {
  const cleanUrl = (url || '').trim().toLowerCase();
  const cleanName = (attachmentName || '').trim().toLowerCase();
  if (!cleanUrl) return false;
  if (cleanName.endsWith('.pdf')) return true;
  if (cleanUrl.endsWith('.pdf')) return true;
  if (cleanUrl.includes('.pdf?')) return true;
  if (cleanUrl.includes('%2f') && cleanUrl.includes('.pdf')) return true;
  if (cleanUrl.includes('drive.google.com/file/d/')) return true;
  if (cleanUrl.includes('drive.google.com/open?id=')) return true;
  if (cleanUrl.includes('dropbox.com/') && (cleanUrl.includes('.pdf') || cleanUrl.includes('raw=1'))) {
    return true;
  }
  return false;
}

/**
 * Extracts a Google Drive file ID from common sharing URL formats.
 */
export function extractGoogleDriveId(url: string): string | null {
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch) return fileMatch[1];
  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (url.includes('drive.google.com') && idMatch) return idMatch[1];
  return null;
}

/**
 * Converts a direct PDF, Google Drive, or Dropbox URL into an embeddable preview URL.
 */
export function getPdfEmbedUrl(rawUrl?: string | null): string | null {
  const url = (rawUrl || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;

  const driveId = extractGoogleDriveId(url);
  if (driveId) {
    return `https://drive.google.com/file/d/${driveId}/preview`;
  }

  if (url.includes('dropbox.com/')) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.delete('dl');
      parsed.searchParams.set('raw', '1');
      return parsed.toString();
    } catch {
      return url;
    }
  }

  return url;
}

/**
 * Returns a direct download URL for Google Drive / Dropbox / Firebase Storage links.
 */
export function getPdfDownloadUrl(rawUrl?: string | null): string | null {
  const url = (rawUrl || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;

  const driveId = extractGoogleDriveId(url);
  if (driveId) {
    return `https://drive.google.com/uc?export=download&id=${driveId}`;
  }

  if (url.includes('dropbox.com/')) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.delete('raw');
      parsed.searchParams.set('dl', '1');
      return parsed.toString();
    } catch {
      return url;
    }
  }

  return url;
}

/**
 * Extracts an embeddable YouTube or Vimeo video URL, if applicable.
 */
export function getVideoEmbedUrl(rawUrl?: string | null): string | null {
  const url = (rawUrl || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;

  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i,
  );
  if (ytMatch) {
    return `https://www.youtube.com/embed/${ytMatch[1]}`;
  }

  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }

  return null;
}

/**
 * Sanitizes an uploaded filename to a compact ASCII slug so the Storage download URL stays short
 * and always satisfies Firestore URL maxLength constraints (<= 400 chars).
 */
function sanitizeStorageFileName(originalName: string): { safeName: string; ext: string } {
  const lower = originalName.toLowerCase();
  const ext = lower.endsWith('.epub') ? 'epub' : 'pdf';
  const base = originalName.replace(/\.[^.]+$/, '');
  const asciiSlug = base
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const safeName = asciiSlug || 'doc';
  return { safeName, ext };
}

/**
 * Formats byte size into a compact human-readable label.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Uploads a PDF or EPUB file to Firebase Storage and returns its download URL and metadata.
 */
export function uploadDocumentToStorage(
  file: File,
  folder: UploadFolder,
  onProgress?: (percent: number) => void,
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isEpub = file.type === 'application/epub+zip' || lower.endsWith('.epub');

    if (!isPdf && !isEpub) {
      reject(new Error('INVALID_TYPE'));
      return;
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
      reject(new Error('FILE_TOO_LARGE'));
      return;
    }

    const { safeName, ext } = sanitizeStorageFileName(file.name);
    const storagePath = `library/${folder}/${Date.now()}_${safeName}.${ext}`;
    const storageRef = ref(storage, storagePath);

    const task = uploadBytesResumable(storageRef, file, {
      contentType: isPdf ? 'application/pdf' : 'application/epub+zip',
      contentDisposition: `inline; filename="${safeName}.${ext}"`,
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0 && onProgress) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress(pct);
        }
      },
      (error) => {
        reject(error);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve({
            url,
            fileName: file.name.slice(0, 120),
            storagePath,
            sizeBytes: file.size,
          });
        } catch (err) {
          reject(err);
        }
      },
    );
  });
}

/**
 * Detects whether a Firebase Storage error is caused by Storage not being enabled or unauthorized.
 */
export function isStorageSetupError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === 'storage/unauthorized' ||
    code === 'storage/unauthenticated' ||
    code === 'storage/bucket-not-found' ||
    code === 'storage/unknown' ||
    code === 'storage/retry-limit-exceeded' ||
    msg.includes('storage/unauthorized') ||
    msg.includes('storage/bucket-not-found')
  );
}
