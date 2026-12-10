/**
 * Image attachments for the prompt composer (paste and drag-and-drop).
 */

import type { AgentImageAttachment } from '@shared/types/api';

export interface ComposerImage extends AgentImageAttachment {
  id: string;
  /** data: URL for the thumbnail */
  url: string;
  name: string;
}

const SUPPORTED_TYPES = new Set<string>(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
/** The API limit is 5 MB of base64; base64 is 4/3 of the raw size. */
const MAX_BASE64_LENGTH = 5 * 1024 * 1024;

let imageCounter = 0;

export function isSupportedImage(file: File): boolean {
  return SUPPORTED_TYPES.has(file.type);
}

/** Read an image file into an attachment, or throw a user-facing error. */
export function readImageFile(file: File): Promise<ComposerImage> {
  if (!isSupportedImage(file)) {
    return Promise.reject(
      new Error(`${file.name || 'File'} is not a PNG, JPEG, GIF or WebP image`)
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name || 'image'}`));
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      const data = url.slice(url.indexOf(',') + 1);
      if (data.length > MAX_BASE64_LENGTH) {
        reject(new Error(`${file.name || 'Image'} is larger than the 5 MB limit`));
        return;
      }
      resolve({
        id: `img-${++imageCounter}`,
        mediaType: file.type as AgentImageAttachment['mediaType'],
        data,
        url,
        name: file.name || 'Pasted image',
      });
    };
    reader.readAsDataURL(file);
  });
}

/** Image files from a paste or drop, plus whether non-image files were included. */
export function collectImageFiles(files: Iterable<File>): { images: File[]; rejected: number } {
  const images: File[] = [];
  let rejected = 0;
  for (const file of files) {
    if (isSupportedImage(file)) images.push(file);
    else rejected++;
  }
  return { images, rejected };
}
