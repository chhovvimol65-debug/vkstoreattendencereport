export interface SaveFileOptions {
  suggestedName: string;
  description: string;
  mimeType: string;
  extensions: string[];
}

export interface SaveFileResult {
  saved: boolean;
  cancelled: boolean;
  method: 'picker' | 'download';
  filename: string;
}

interface FileSystemWritableLike {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface FileSystemFileHandleLike {
  name?: string;
  createWritable: () => Promise<FileSystemWritableLike>;
}

type ShowSaveFilePickerFn = (options?: {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}) => Promise<FileSystemFileHandleLike>;

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Prompts native File Save Dialog (File System Access API) when supported so users
 * can select destination folder & filename, with clean fallback to standard browser
 * download on unsupported browsers or cross-origin iframes.
 */
export async function saveBlobWithPicker(
  blob: Blob,
  options: SaveFileOptions
): Promise<SaveFileResult> {
  const picker =
    typeof window !== 'undefined'
      ? (window as unknown as { showSaveFilePicker?: ShowSaveFilePickerFn }).showSaveFilePicker
      : undefined;

  if (typeof picker === 'function') {
    try {
      const handle = await picker({
        suggestedName: options.suggestedName,
        types: [
          {
            description: options.description,
            accept: {
              [options.mimeType]: options.extensions,
            },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return {
        saved: true,
        cancelled: false,
        method: 'picker',
        filename: handle.name || options.suggestedName,
      };
    } catch (err: unknown) {
      const domErr = err as { name?: string };
      // User explicitly dismissed or cancelled the Save dialog
      if (domErr?.name === 'AbortError') {
        return {
          saved: false,
          cancelled: true,
          method: 'picker',
          filename: options.suggestedName,
        };
      }
      // SecurityError (e.g. iframe restrictions) or other API restriction -> fall back cleanly
    }
  }

  triggerBlobDownload(blob, options.suggestedName);
  return {
    saved: true,
    cancelled: false,
    method: 'download',
    filename: options.suggestedName,
  };
}
