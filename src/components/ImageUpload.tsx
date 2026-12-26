"use client";

import { useState, useRef, useCallback } from "react";
import { Image as ImageIcon } from "lucide-react";
import { Button, cn } from "@steward-apps/ui";

interface ImageUploadProps {
  name: string;
  currentImage?: string | null;
  onUpload?: (dataUri: string) => void;
  className?: string;
}

export default function ImageUpload({
  name,
  currentImage,
  onUpload,
  className = "",
}: ImageUploadProps) {
  const [preview, setPreview] = useState<string | null>(currentImage || null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setUploading(true);

    try {
      // Validate on client side first
      const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        throw new Error("Invalid file type. Only JPEG, PNG, GIF, and WebP are allowed.");
      }

      if (file.size > 2 * 1024 * 1024) {
        throw new Error("File too large. Maximum size is 2MB.");
      }

      // Upload to API
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/upload/image", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Upload failed");
      }

      setPreview(data.dataUri);
      
      // Update hidden input for form submission
      if (hiddenInputRef.current) {
        hiddenInputRef.current.value = data.dataUri;
      }

      onUpload?.(data.dataUri);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }, [onUpload]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  const handleRemove = () => {
    setPreview(null);
    setError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    if (hiddenInputRef.current) {
      hiddenInputRef.current.value = "";
    }
  };

  return (
    <div className={className}>
      {/* Hidden input for form submission */}
      <input
        type="hidden"
        name={name}
        ref={hiddenInputRef}
        defaultValue={currentImage || ""}
      />

      <div
        className={cn(
          "flex flex-col items-center gap-3 rounded-lg border-2 border-dashed border-border p-6 text-center text-sm",
          dragActive && "border-primary bg-primary/10"
        )}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        {preview ? (
          <img
            src={preview}
            alt="Current photo"
            width={128}
            height={128}
            className="size-32 rounded-full border border-border object-cover"
          />
        ) : (
          <ImageIcon className="size-10 text-muted" aria-hidden />
        )}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            loading={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {preview ? "Change" : "Upload a photo"}
          </Button>
          {preview && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 text-danger"
              disabled={uploading}
              onClick={handleRemove}
            >
              Remove
            </Button>
          )}
        </div>
        <p className="text-muted">Or drag and drop. PNG, JPG, GIF, WebP up to 2MB</p>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-center text-sm text-danger">
          {error}
        </p>
      )}

      {/* Hidden file input */}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        onChange={handleInputChange}
        className="hidden"
      />
    </div>
  );
}
