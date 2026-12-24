'use client';

import { useRef, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';

const DEFAULT_IDLE = 'Drop a file here, or choose one';

/**
 * Pick a spreadsheet by clicking, or by dropping it here.
 *
 * Dropping is what people try first with a file already open in Explorer, and a
 * box that looks droppable but is not reads as broken. Both imports use this one
 * component, so the two behave identically.
 *
 * The counter matters: dragging over a child element fires dragleave on the
 * parent, so tracking a boolean makes the highlight flicker as the pointer
 * crosses the icon. Counting enter/leave pairs keeps it steady.
 */
export function FileDropzone({
  file,
  onFile,
  accept = '.xlsx',
  hint = 'Max 5 MB',
  disabled = false,
  idleText = DEFAULT_IDLE,
  overText = 'Drop it here',
}: {
  file: File | null;
  onFile: (file: File) => void;
  accept?: string;
  hint?: string;
  disabled?: boolean;
  idleText?: string;
  overText?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);

  const accepts = (name: string) =>
    accept
      .split(',')
      .map((a) => a.trim().toLowerCase())
      .some((a) => name.toLowerCase().endsWith(a));

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        if (disabled) return;
        depth.current += 1;
        setOver(true);
      }}
      onDragOver={(e) => {
        // Without this the browser opens the file instead of handing it over.
        e.preventDefault();
        if (!disabled) e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        depth.current -= 1;
        if (depth.current <= 0) {
          depth.current = 0;
          setOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        if (disabled) return;

        const dropped = e.dataTransfer.files?.[0];
        // A wrong file type is rejected here rather than sent to the server to
        // come back as a parse error.
        if (dropped && accepts(dropped.name)) onFile(dropped);
      }}
      className={cn(
        'rounded-lg border border-dashed transition-colors',
        over ? 'border-primary bg-primary/5' : 'border-border',
        disabled && 'opacity-60',
      )}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className="flex min-h-11 w-full flex-col items-center gap-1 sm:gap-2 rounded-lg px-4 py-4 text-center sm:py-8 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {over ? (
          <Upload className="h-6 w-6 text-primary" />
        ) : (
          <FileSpreadsheet className="h-6 w-6 text-muted-foreground" />
        )}
        <span className="text-xs sm:text-sm font-medium">
          {over ? (
            overText
          ) : file ? (
            <span className="break-all">{file.name}</span>
          ) : idleText === DEFAULT_IDLE ? (
            <>
              <span className="[@media(pointer:coarse)]:hidden">{idleText}</span>
              <span className="hidden [@media(pointer:coarse)]:inline">Tap to choose a file</span>
            </>
          ) : (
            idleText
          )}
        </span>
        <span className="text-[11px] text-muted-foreground sm:text-xs">{hint}</span>
      </button>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          if (chosen) onFile(chosen);
          // Cleared so picking the SAME file twice still fires a change.
          e.target.value = '';
        }}
      />
    </div>
  );
}
